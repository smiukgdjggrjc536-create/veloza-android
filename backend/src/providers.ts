import type { Env, ProviderOption, Source } from "./types";
import { isTestMode } from "./security";
import { storeProviderMedia } from "./storage";

type ProviderRow = {
 id:string;name:string;source:string;endpoint:string;method:"GET"|"POST";request_json:string;
 auth_header_name:string|null;secret_env_name:string|null;options_path:string;id_path:string;
 label_path:string;mime_type_path:string;size_path:string|null;download_url_path:string;
 url_hosts_json:string;download_hosts_json:string;priority:number;enabled:number;
};
type LinkState={id:string;url:string;mimeType:string};
type JobState={providerId:string;providerName:string;links:LinkState[];downloadHosts:string[]};

const pathValue=(value:any,path:string):any=>{
 if(!path||path==="$")return value;
 return path.replace(/^\$\.?/,"").split(".").filter(Boolean).reduce((v,k)=>v==null?undefined:/^\d+$/.test(k)?v[Number(k)]:v[k],value);
};
const safeHosts=(raw:string)=>{try{const a=JSON.parse(raw);return Array.isArray(a)?a.filter((x):x is string=>typeof x==="string").map(x=>x.toLowerCase()):[]}catch{return []}};
const hostAllowed=(raw:string,hosts:string[])=>{
 let u:URL;try{u=new URL(raw)}catch{return false}
 if(u.protocol!=="https:"||u.username||u.password||u.href.length>4096)return false;
 const host=u.hostname.toLowerCase();
 if(/^[0-9.]+$/.test(host)||host.includes(":")||host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal"))return false;
 return hosts.some(root=>host===root||host.endsWith("."+root));
};
const secretValue=(env:Env,name:string|null)=>name?env[name] as string|undefined:undefined;

async function recordAttempt(env:Env,jobId:string,provider:string,started:number,outcome:"success"|"failure",errorCode:string|null=null){
 try{await env.DB.prepare("INSERT INTO provider_attempts(id,job_id,provider,outcome,error_code,started_at,finished_at,duration_ms) VALUES(?,?,?,?,?,?,?,?)")
 .bind(crypto.randomUUID(),jobId,provider,outcome,errorCode,new Date(started).toISOString(),new Date().toISOString(),Math.max(0,Date.now()-started)).run()}catch{}
}
async function requestProvider(env:Env,p:ProviderRow,inputUrl:string){
 const cfg=JSON.parse(p.request_json||"{}") as {urlLocation?:"query"|"body";urlParameter?:string;staticParams?:Record<string,unknown>};
 const url=new URL(p.endpoint);
 const params={...(cfg.staticParams||{})};
 if(p.method==="GET")for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
 const body:any={...params};
 const urlParameter=typeof cfg.urlParameter==="string"&&/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(cfg.urlParameter)?cfg.urlParameter:"url";
 if(p.method==="GET"||(cfg.urlLocation||"query")==="query")url.searchParams.set(urlParameter,inputUrl);
 else body[urlParameter]=inputUrl;
 const headers:Record<string,string>={accept:"application/json"};
 const secret=secretValue(env,p.secret_env_name);
 if(p.secret_env_name&&!secret)throw new Error("PROVIDER_SECRET_NOT_CONFIGURED");
 if(p.auth_header_name&&secret)headers[p.auth_header_name]=secret;
 const response=await fetch(url,{method:p.method,headers,redirect:"manual",signal:AbortSignal.timeout(20000),
 ...(p.method==="POST"?{body:JSON.stringify(body),"headers":{...headers,"content-type":"application/json"}}:{})});
 if(response.status>=300&&response.status<400)throw new Error("PROVIDER_REDIRECT_BLOCKED");
 if(!response.ok)throw new Error(response.status===429?"PROVIDER_RATE_LIMITED":response.status===401||response.status===403?"PROVIDER_AUTH_FAILED":"PROVIDER_HTTP_"+response.status);
 const data=await response.json().catch(()=>{throw new Error("PROVIDER_INVALID_JSON")});
 const raw=pathValue(data,p.options_path);
 const items=Array.isArray(raw)?raw:raw&&typeof raw==="object"?[raw]:[];
 const downloadHosts=safeHosts(p.download_hosts_json);
 const urlHosts=safeHosts(p.url_hosts_json);
 const options:ProviderOption[]=[];const links:LinkState[]=[];
 for(const [i,item] of items.slice(0,30).entries()){
  const link=pathValue(item,p.download_url_path);
  if(typeof link!=="string"||!hostAllowed(link,downloadHosts))continue;
  const rawId=pathValue(item,p.id_path),rawLabel=pathValue(item,p.label_path),rawMime=pathValue(item,p.mime_type_path),rawSize=p.size_path?pathValue(item,p.size_path):null;
  const id=String(rawId??i).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,80)||String(i);
  const label=String(rawLabel??"Download").slice(0,100);
  const mimeType=String(rawMime??"application/octet-stream").slice(0,100);
  const estimatedBytes=Number.isSafeInteger(Number(rawSize))&&Number(rawSize)>=0?Number(rawSize):null;
  if(!/^(video|audio)\//.test(mimeType)&&mimeType!=="application/octet-stream")continue;
  const optionId=p.id+"_"+id;
  options.push({id:optionId,label,mimeType,estimatedBytes});
  links.push({id:optionId,url:link,mimeType});
 }
 if(!options.length)throw new Error("PROVIDER_NO_VALID_OPTIONS");
 return {options,state:{providerId:p.id,providerName:p.name,links,downloadHosts}};
}
const MAX_YOUTUBE_MEDIA_BYTES = 1024 * 1024 * 1024; // 1 GiB

type FastSaverLink={id:string;url:string;mimeType:string;label:string;size:number|null};
type FastSaverState={kind:"fastsaver";source:Source;url:string;links:FastSaverLink[];accountEnvName:string};
const FASTSAVER_SECRET_NAMES=["FASTSAVER_API_KEY","FASTSAVER_API_KEY_2","FASTSAVER_API_KEY_3","FASTSAVER_API_KEY_4","FASTSAVER_API_KEY_5","FASTSAVER_API_KEY_6","FASTSAVER_API_KEY_7"];
async function ensureFastSaverTables(env:Env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS fastsaver_account_config (secret_name TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, source_scope TEXT NOT NULL DEFAULT 'mixed', priority INTEGER NOT NULL DEFAULT 100, daily_limit INTEGER NOT NULL DEFAULT 0, monthly_limit INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS fastsaver_usage (id TEXT PRIMARY KEY, secret_name TEXT NOT NULL, job_id TEXT NOT NULL, source TEXT NOT NULL, action TEXT NOT NULL, credits REAL, outcome TEXT NOT NULL, created_at TEXT NOT NULL)").run();
}
async function getFastSaverAccounts(env:Env){
 const configured=FASTSAVER_SECRET_NAMES.flatMap((secretName,index)=>String(env[secretName]||"").trim()?[{secretName,index}]:[]);
 if(!configured.length)return [];
 await ensureFastSaverTables(env);
 const statement=env.DB.prepare("SELECT * FROM fastsaver_account_config") as any;
 const rows=typeof statement.all==="function"?await statement.all():{results:[]};
 const configs=new Map((rows.results||[]).map((r:any)=>[r.secret_name,r]));
 return configured.map(({secretName,index})=>{
  const c=configs.get(secretName) as any;
  return {secretName,label:"FastSaverAPI · Account "+(index+1),configured:true,enabled:c?!!c.enabled:true,sourceScope:c?.source_scope||"mixed",priority:Number(c?.priority??(index+1)*10),dailyLimit:Number(c?.daily_limit||0),monthlyLimit:Number(c?.monthly_limit||0)};
 });
}
async function recordFastSaverUsage(env:Env,secretName:string,jobId:string,source:string,action:string,credits:number|null,outcome:string){
 try{await ensureFastSaverTables(env);await env.DB.prepare("INSERT INTO fastsaver_usage(id,secret_name,job_id,source,action,credits,outcome,created_at) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),secretName,jobId,source,action,credits,outcome,new Date().toISOString()).run()}catch{}
}
async function chooseFastSaverAccount(env:Env,source:string){
 const accounts=await getFastSaverAccounts(env);
 if(!accounts.length)throw new Error("FASTSAVER_SECRET_NOT_CONFIGURED");
 for(const a of accounts.sort((x,y)=>x.priority-y.priority)){
  if(!a.enabled||(a.sourceScope!=="mixed"&&a.sourceScope!==source))continue;
  const usageStatement=env.DB.prepare("SELECT SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS today, SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS month FROM fastsaver_usage WHERE secret_name=? AND outcome='success'").bind(new Date(Date.now()-86400000).toISOString(),new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString(),a.secretName) as any;
  const usage=typeof usageStatement.first==="function"?await usageStatement.first():{today:0,month:0};
  if(a.dailyLimit>0&&Number(usage?.today||0)>=a.dailyLimit)continue;
  if(a.monthlyLimit>0&&Number(usage?.month||0)>=a.monthlyLimit)continue;
  return a;
 }
 throw new Error("FASTSAVER_NO_ELIGIBLE_ACCOUNT");
}
async function fastSaverRequest(env:Env,path:string,init:RequestInit={},secretName="FASTSAVER_API_KEY"){
 const key=String(env[secretName]||"");
 if(!key)throw new Error("FASTSAVER_SECRET_NOT_CONFIGURED");
 const headers=new Headers(init.headers);headers.set("X-Api-Key",key);headers.set("Accept","application/json");
 const response=await fetch(new URL(path,"https://api.fastsaver.io"),{...init,headers,redirect:"manual",signal:init.signal||AbortSignal.timeout(30000)});
 if(response.status>=300&&response.status<400)throw new Error("FASTSAVER_REDIRECT_BLOCKED");
 const data=await response.json().catch(()=>{throw new Error("FASTSAVER_INVALID_JSON")}) as any;
 if(!response.ok||data?.ok!==true)throw new Error(response.status===429?"FASTSAVER_RATE_LIMITED":response.status===401?"FASTSAVER_AUTH_FAILED":response.status===503?"FASTSAVER_TEMPORARILY_UNAVAILABLE":String(data?.detail||"FASTSAVER_REQUEST_FAILED").slice(0,120));
 return data;
}
function fastSaverDownloadHost(raw:string){
 try{
  const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password)return false;
  const h=u.hostname.toLowerCase();
  if(h==="localhost"||h.endsWith(".localhost")||h.endsWith(".local")||h.endsWith(".internal"))return false;
  if(/^(127\\.|10\\.|192\\.168\\.|169\\.254\\.|0\\.)/.test(h)||/^172\\.(1[6-9]|2[0-9]|3[01])\\./.test(h))return false;
  return h.includes(".");
 }catch{return false}
}
export async function getFastSaverSourceScope(env:Env):Promise<"youtube"|"tiktok"|"mixed">{
 try{
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS provider_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
  const statement=env.DB.prepare("SELECT setting_value FROM provider_settings WHERE setting_key='fastsaver_source_scope'") as any;
  if(typeof statement.first!=="function")return "mixed";
  const row=await statement.first();
  const value=String(row?.setting_value||"mixed");
  return value==="youtube"||value==="tiktok"?value:"mixed";
 }catch{return "mixed"}
}
export async function setFastSaverSourceScope(env:Env,scope:"youtube"|"tiktok"|"mixed"){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS provider_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
 await env.DB.prepare("INSERT INTO provider_settings(setting_key,setting_value,updated_at) VALUES('fastsaver_source_scope',?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at")
 .bind(scope,new Date().toISOString()).run();
}
export async function resolveJob(env:Env,source:Source,inputUrl:string,jobId:string){
 if(isTestMode(env))throw new Error("LIVE_PROVIDER_MODE_REQUIRED");
 if(source!=="youtube"&&source!=="tiktok")return null;
 const started=Date.now();
 let account:any=null;
 try{
  account=await chooseFastSaverAccount(env,source);
  let links:FastSaverLink[]=[];
  if(source==="youtube"){
   if(!validYoutubeUrl(inputUrl))throw new Error("INVALID_SOURCE_URL");
   const info=await fastSaverRequest(env,"/v1/youtube/info?url="+encodeURIComponent(inputUrl),{},account.secretName);
   if(info?.ok!==true)throw new Error(String(info?.detail||"FASTSAVER_INFO_FAILED").slice(0,120));
    if(!Array.isArray(info.formats))throw new Error("FASTSAVER_FORMATS_UNAVAILABLE");
   for(const f of info.formats){
    const format=String(f?.format||"");
    if(!format||!["video","audio"].includes(String(f?.type||"")))continue;
    const reportedSize=Number(f.filesize);
    if(Number.isFinite(reportedSize)&&reportedSize>MAX_YOUTUBE_MEDIA_BYTES)continue;
    const id="fs_"+format.replace(/[^a-zA-Z0-9_-]/g,"_");
    const label=String(f.type==="audio"?"Audio · MP3":"Video · "+format).slice(0,100);
    links.push({id,url:"",mimeType:f.type==="audio"?"audio/mpeg":"video/mp4",label,size:Number.isSafeInteger(Number(f.filesize))?Number(f.filesize):null});
   }
   const unique=new Map<string,FastSaverLink>();for(const x of links)unique.set(x.id,x);links=[...unique.values()].slice(0,12);
   if(!links.length)throw new Error("FASTSAVER_NO_FORMATS");
  }else{
   const result=await fastSaverRequest(env,"/v1/fetch?url="+encodeURIComponent(inputUrl),{},account.secretName);
   const media=Array.isArray(result.items)?result.items:[result];
   for(const [i,item] of media.entries()){
    const url=String(item?.download_url||"");
    if(!url||!fastSaverDownloadHost(url))continue;
    links.push({id:"fs_tiktok_"+i,url,mimeType:"video/mp4",label:media.length>1?"Photo/video · "+(i+1):"HD video · No watermark",size:Number.isSafeInteger(Number(item?.filesize))?Number(item.filesize):null});
   }
   if(!links.length)throw new Error("FASTSAVER_NO_DOWNLOAD_URL");
  }
  const state:FastSaverState={kind:"fastsaver",source,url:inputUrl,links,accountEnvName:account.secretName};
  const options:ProviderOption[]=links.map(x=>({id:x.id,label:x.label,mimeType:x.mimeType,estimatedBytes:x.size}));
  await recordAttempt(env,jobId,"FastSaverAPI:"+account.secretName,started,"success");
  await recordFastSaverUsage(env,account.secretName,jobId,source,source==="youtube"?"youtube_info":"tiktok_fetch",source==="youtube"?2:1.5,"success");
  return {status:"ready",providerJobId:JSON.stringify(state),options,testMode:false};
 }catch(e){
  const code=e instanceof Error?e.message:"FASTSAVER_PROVIDER_FAILED";
  await recordAttempt(env,jobId,"FastSaverAPI:"+(account?.secretName||"unselected"),started,"failure",code);
  throw e;
 }
}
export async function selectOption(env:Env,source:Source,job:any,optionId:string){
 let state:FastSaverState;
 try{state=JSON.parse(String(job.provider_job_id||"")) as FastSaverState}catch{throw new Error("FASTSAVER_JOB_STATE_INVALID")}
 if(state.kind!=="fastsaver"||state.source!==source||!Array.isArray(state.links))throw new Error("FASTSAVER_JOB_STATE_INVALID");
 const option=state.links.find(x=>x.id===optionId);if(!option)throw new Error("INVALID_OPTION");
 if(source==="youtube"&&option.size!==null&&option.size>MAX_YOUTUBE_MEDIA_BYTES)throw new Error("MEDIA_SIZE_UNSUPPORTED");
 let downloadUrl=option.url;
 if(source==="youtube"){
  const format=option.id.slice(3).replace(/_/g,"");
  const attemptStarted=Date.now();
  let data:any;
  try {
   data=await fastSaverRequest(env,"/v1/youtube/download",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({url:state.url,format})},state.accountEnvName);
   if(data?.ok!==true)throw new Error(String(data?.detail||"FASTSAVER_DOWNLOAD_FAILED").slice(0,120));
   await recordAttempt(env,job.id,"FastSaverAPI:"+state.accountEnvName,attemptStarted,"success");
   await recordFastSaverUsage(env,state.accountEnvName,job.id,source,"youtube_download",/^(1440p|2160p)$/.test(format)?25:15,"success");
  } catch(error) {
   await recordAttempt(env,job.id,"FastSaverAPI:"+state.accountEnvName,attemptStarted,"failure",error instanceof Error?error.message:"FASTSAVER_DOWNLOAD_FAILED");
   await recordFastSaverUsage(env,state.accountEnvName,job.id,source,"youtube_download",null,"failure");
   throw error;
  }
   downloadUrl=String(data.download_url||"");
  if(!downloadUrl||!fastSaverDownloadHost(downloadUrl))throw new Error("FASTSAVER_DOWNLOAD_URL_INVALID");
 }
 if(!fastSaverDownloadHost(downloadUrl))throw new Error("FASTSAVER_DOWNLOAD_URL_INVALID");
 if(env.FILEBASE_ACCESS_KEY&&env.FILEBASE_SECRET_KEY){
  const stored=await storeProviderMedia(env,downloadUrl,job.id,option.mimeType);
  return {downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:false,objectKey:stored.key,provider:"fastsaver"};
 }
 return {downloadUrl,expiresAt:new Date(Date.now()+5*60*1000).toISOString(),testMode:false,objectKey:null,provider:"fastsaver"};
}
export async function testProvider(env:Env,id:string,sampleUrl:string){
 const p=await env.DB.prepare("SELECT * FROM provider_integrations WHERE id=?").bind(id).first<ProviderRow>();
 if(!p)throw new Error("PROVIDER_NOT_FOUND");
 const parsed=new URL(sampleUrl);
 if(!safeHosts(p.url_hosts_json).some(root=>parsed.hostname.toLowerCase()===root||parsed.hostname.toLowerCase().endsWith("."+root)))throw new Error("SAMPLE_URL_HOST_NOT_SUPPORTED");
 const result=await requestProvider(env,p,sampleUrl);
 return {ok:true,providerId:p.id,providerName:p.name,optionsCount:result.options.length,options:result.options};
}

function validYoutubeUrl(raw:string){
 try{const u=new URL(raw);return u.protocol==="https:"&&["youtube.com","www.youtube.com","m.youtube.com","youtu.be","music.youtube.com"].some(h=>u.hostname===h||u.hostname.endsWith("."+h))}catch{return false}
}

export async function listFastSaverAccountStatus(env:Env){
 const accounts=await getFastSaverAccounts(env);
 return Promise.all(accounts.map(async a=>{
  const [balance,usage]=await Promise.all([
   (async()=>{try{const response=await fetch("https://api.fastsaver.io/v1/balance",{headers:{"X-Api-Key":String(env[a.secretName]),"Accept":"application/json"},signal:AbortSignal.timeout(10000)});const d:any=await response.json().catch(()=>({}));if(!response.ok||d?.ok!==true)return {status:response.status===401?"invalid_key":"unavailable"};return {status:"live",credits:Number.isFinite(Number(d.credits))?Number(d.credits):null,plan:typeof d.plan==="string"?d.plan:null,rpmLimit:Number.isFinite(Number(d.rpm_limit))?Number(d.rpm_limit):null,checkedAt:new Date().toISOString()}}catch{return {status:"unavailable"}}})(),
   env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN outcome='success' THEN 1 ELSE 0 END) AS successes, SUM(CASE WHEN outcome='failure' THEN 1 ELSE 0 END) AS failures, MAX(created_at) AS last_used_at, SUM(CASE WHEN credits IS NOT NULL THEN credits ELSE 0 END) AS tracked_credits FROM fastsaver_usage WHERE secret_name=?").bind(a.secretName).first<any>()
  ]);
  return {...a,balance,usage:{total:Number(usage?.total||0),successes:Number(usage?.successes||0),failures:Number(usage?.failures||0),lastUsedAt:usage?.last_used_at||null,trackedCredits:Number(usage?.tracked_credits||0)}};
 }));
}
export async function updateFastSaverAccount(env:Env,secretName:string,body:any){
 const names=["FASTSAVER_API_KEY","FASTSAVER_API_KEY_2","FASTSAVER_API_KEY_3","FASTSAVER_API_KEY_4","FASTSAVER_API_KEY_5","FASTSAVER_API_KEY_6","FASTSAVER_API_KEY_7"];
 if(!names.includes(secretName)||!String(env[secretName]||"").trim())throw new Error("FASTSAVER_ACCOUNT_NOT_CONFIGURED");
 const enabled=body.enabled===true,scope=String(body.sourceScope||"mixed"),priority=Number(body.priority??100),dailyLimit=Number(body.dailyLimit??0),monthlyLimit=Number(body.monthlyLimit??0);
 if(!["youtube","tiktok","mixed"].includes(scope)||!Number.isInteger(priority)||priority<1||priority>999||!Number.isInteger(dailyLimit)||dailyLimit<0||dailyLimit>1000000||!Number.isInteger(monthlyLimit)||monthlyLimit<0||monthlyLimit>10000000)throw new Error("INVALID_ACCOUNT_CONFIGURATION");
 await ensureFastSaverTables(env);
 await env.DB.prepare("INSERT INTO fastsaver_account_config(secret_name,enabled,source_scope,priority,daily_limit,monthly_limit,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(secret_name) DO UPDATE SET enabled=excluded.enabled,source_scope=excluded.source_scope,priority=excluded.priority,daily_limit=excluded.daily_limit,monthly_limit=excluded.monthly_limit,updated_at=excluded.updated_at").bind(secretName,enabled?1:0,scope,priority,dailyLimit,monthlyLimit,new Date().toISOString()).run();
 return {ok:true};
}
