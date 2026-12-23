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
export async function resolveJob(env:Env,source:Source,inputUrl:string,jobId:string){
 if(isTestMode(env))throw new Error("LIVE_PROVIDER_MODE_REQUIRED");
 if(source!=="tiktok")return null;
 const builtinKeys=!!env.BOXLAND_API_KEY||!!env.TIKULTRA_API_KEY;
 if(builtinKeys){
  const {resolveBuiltinTikTok}=await import("./builtin-providers");
  return await resolveBuiltinTikTok(env,inputUrl,jobId,recordAttempt);
 }
 const candidates=await env.DB.prepare("SELECT * FROM provider_integrations WHERE source=? AND enabled=1 ORDER BY priority ASC,created_at ASC").bind(source).all<ProviderRow>();
 const providers=candidates.results||[];
 if(!providers.length)throw new Error("PROVIDER_NOT_CONFIGURED");
 const failures:string[]=[];
 for(const p of providers){
  for(let attempt=0;attempt<2;attempt++){
   const started=Date.now();
   try{
    const allowedUrlHosts=safeHosts(p.url_hosts_json);
    let parsed:URL;try{parsed=new URL(inputUrl)}catch{throw new Error("INVALID_SOURCE_URL")}
    if(!allowedUrlHosts.some(root=>parsed.hostname.toLowerCase()===root||parsed.hostname.toLowerCase().endsWith("."+root)))throw new Error("SOURCE_HOST_NOT_SUPPORTED");
    const resolved=await requestProvider(env,p,inputUrl);
    await recordAttempt(env,jobId,p.id,started,"success");
    return {status:"ready",providerJobId:JSON.stringify(resolved.state),options:resolved.options,testMode:false};
   }catch(error){
    const code=error instanceof Error?(error.name==="TimeoutError"?"PROVIDER_TIMEOUT":error.name==="TypeError"?"PROVIDER_NETWORK_ERROR":error.message):"PROVIDER_FAILED";
    await recordAttempt(env,jobId,p.id,started,"failure",code);
    const retryable=code==="PROVIDER_RATE_LIMITED"||code==="PROVIDER_TIMEOUT"||code==="PROVIDER_NETWORK_ERROR"||/^PROVIDER_HTTP_5\d\d$/.test(code);
    if(attempt===0&&retryable)continue;
    failures.push(code);break;
   }
  }
 }
 throw new Error(failures[failures.length-1]||"ALL_PROVIDERS_FAILED");
}
export async function selectOption(env:Env,_source:Source,job:any,optionId:string){
 let state:JobState;try{state=JSON.parse(String(job.provider_job_id||"")) as JobState}catch{throw new Error("PROVIDER_JOB_STATE_INVALID")}
 if(!state||typeof state.providerId!=="string"||!Array.isArray(state.links))throw new Error("PROVIDER_JOB_STATE_INVALID");
 const link=state.links.find(x=>x.id===optionId);
 if(!link||!hostAllowed(link.url,state.downloadHosts||[]))throw new Error("INVALID_OPTION");
 if(env.FILEBASE_ACCESS_KEY&&env.FILEBASE_SECRET_KEY){
  const stored=await storeProviderMedia(env,link.url,job.id,link.mimeType);
  return {downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:false,objectKey:stored.key,provider:state.providerId};
 }
 return {downloadUrl:link.url,expiresAt:new Date(Date.now()+10*60*1000).toISOString(),testMode:false,provider:state.providerId};
}
export async function testProvider(env:Env,id:string,sampleUrl:string){
 const p=await env.DB.prepare("SELECT * FROM provider_integrations WHERE id=?").bind(id).first<ProviderRow>();
 if(!p)throw new Error("PROVIDER_NOT_FOUND");
 const parsed=new URL(sampleUrl);
 if(!safeHosts(p.url_hosts_json).some(root=>parsed.hostname.toLowerCase()===root||parsed.hostname.toLowerCase().endsWith("."+root)))throw new Error("SAMPLE_URL_HOST_NOT_SUPPORTED");
 const result=await requestProvider(env,p,sampleUrl);
 return {ok:true,providerId:p.id,providerName:p.name,optionsCount:result.options.length,options:result.options};
}
