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
 if(source==="youtube")return await resolveYouTube(env,inputUrl,jobId);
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
 if(_source==="youtube")return await selectYouTubeOption(env,job,optionId);
 let state:JobState;try{state=JSON.parse(String(job.provider_job_id||"")) as JobState}catch{throw new Error("PROVIDER_JOB_STATE_INVALID")}
 if(!state||typeof state.providerId!=="string"||!Array.isArray(state.links))throw new Error("PROVIDER_JOB_STATE_INVALID");
 const link=state.links.find(x=>x.id===optionId);
 if(!link||!hostAllowed(link.url,state.downloadHosts||[]))throw new Error("INVALID_OPTION");
 if(env.FILEBASE_ACCESS_KEY&&env.FILEBASE_SECRET_KEY){
  const stored=await storeProviderMedia(env,link.url,job.id,link.mimeType);
  return {downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:false,objectKey:stored.key,provider:state.providerId};
 }
 return {downloadUrl:link.url,expiresAt:new Date(Date.now()+10*60*1000).toISOString(),testMode:false,objectKey:null,provider:state.providerId};
}
export async function testProvider(env:Env,id:string,sampleUrl:string){
 const p=await env.DB.prepare("SELECT * FROM provider_integrations WHERE id=?").bind(id).first<ProviderRow>();
 if(!p)throw new Error("PROVIDER_NOT_FOUND");
 const parsed=new URL(sampleUrl);
 if(!safeHosts(p.url_hosts_json).some(root=>parsed.hostname.toLowerCase()===root||parsed.hostname.toLowerCase().endsWith("."+root)))throw new Error("SAMPLE_URL_HOST_NOT_SUPPORTED");
 const result=await requestProvider(env,p,sampleUrl);
 return {ok:true,providerId:p.id,providerName:p.name,optionsCount:result.options.length,options:result.options};
}

type YtInfoState={kind:"youtube";url:string;formats:Array<any>};
const ytBase=(env:Env)=>String(env.YT_DLP_BASE_URL||"").replace(/\/$/,"");
const ytKey=(env:Env)=>String(env.YT_DLP_API_KEY||"");
async function ytRequest(env:Env,path:string,init:RequestInit={}){
 const base=ytBase(env),key=ytKey(env);
 if(!base||!key)throw new Error("YOUTUBE_ENGINE_NOT_CONFIGURED");
 const u=new URL(path,base);
 if(u.origin!==new URL(base).origin)throw new Error("YOUTUBE_ENGINE_URL_INVALID");
 const headers=new Headers(init.headers);headers.set("X-API-Key",key);headers.set("Accept","application/json");
 const response=await fetch(u,{...init,headers,redirect:"manual",signal:init.signal||AbortSignal.timeout(25000)});
 if(response.status>=300&&response.status<400)throw new Error("YOUTUBE_ENGINE_REDIRECT_BLOCKED");
 if(!response.ok)throw new Error(response.status===401||response.status===403?"YOUTUBE_ENGINE_AUTH_FAILED":response.status===429?"YOUTUBE_ENGINE_RATE_LIMITED":"YOUTUBE_ENGINE_HTTP_"+response.status);
 return response;
}
async function ytCreateTask(env:Env,route:string,payload:Record<string,unknown>){
 const res=await ytRequest(env,route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
 const data=await res.json() as any;
 if(typeof data.task_id!=="string"||!data.task_id)throw new Error("YOUTUBE_ENGINE_TASK_ID_MISSING");
 return data.task_id as string;
}
async function ytWait(env:Env,taskId:string){
 const base=ytBase(env);
 for(let i=0;i<90;i++){
  const response=await ytRequest(env,"/status/"+encodeURIComponent(taskId));
  const state=await response.json() as any;
  if(state.status==="completed"){
   if(typeof state.file!=="string"||!state.file.startsWith("/files/"))throw new Error("YOUTUBE_ENGINE_FILE_MISSING");
   return state;
  }
  if(state.status==="error")throw new Error("YOUTUBE_ENGINE_TASK_FAILED");
  if(!["waiting","processing"].includes(String(state.status)))throw new Error("YOUTUBE_ENGINE_TASK_STATE_INVALID");
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 throw new Error("YOUTUBE_ENGINE_TIMEOUT");
}
async function ytInfo(env:Env,url:string){
 const taskId=await ytCreateTask(env,"/get_info",{url});
 const task=await ytWait(env,taskId);
 const response=await ytRequest(env,task.file);
 const info=await response.json() as any;
 if(!Array.isArray(info.formats))throw new Error("YOUTUBE_FORMATS_UNAVAILABLE");
 return info;
}
async function resolveYouTube(env:Env,inputUrl:string,jobId:string){
 const started=Date.now();
 try{
  const info=await ytInfo(env,inputUrl);
  const formats=info.formats.filter((f:any)=>f&&typeof f.format_id==="string"&&f.format_id.length<=100);
  const heights:number[]=[...new Set<number>(formats.filter((f:any)=>Number(f.height)>0&&f.vcodec&&f.vcodec!=="none").map((f:any)=>Number(f.height)))].sort((a,b)=>b-a).slice(0,8);
  const options:ProviderOption[]=[];
  for(const h of heights){
   options.push({id:"youtube_video_"+h,label:"Video · "+h+"p",mimeType:"video/mp4",estimatedBytes:null});
  }
  if(formats.some((f:any)=>f.acodec&&f.acodec!=="none")){
   options.push({id:"youtube_audio",label:"Audio · MP3",mimeType:"audio/mpeg",estimatedBytes:null});
  }
  if(!options.length)throw new Error("YOUTUBE_NO_SUPPORTED_FORMATS");
  const state:YtInfoState={kind:"youtube",url:inputUrl,formats:options.map(o=>({id:o.id,label:o.label,mimeType:o.mimeType}))};
  await recordAttempt(env,jobId,"yt-dlp-host",started,"success");
  return {status:"ready",providerJobId:JSON.stringify(state),options,testMode:false};
 }catch(e){
  const code=e instanceof Error?e.message:"YOUTUBE_PROVIDER_FAILED";
  await recordAttempt(env,jobId,"yt-dlp-host",started,"failure",code);
  throw e;
 }
}
async function selectYouTubeOption(env:Env,job:any,optionId:string){
 let state:YtInfoState;
 try{state=JSON.parse(String(job.provider_job_id||"")) as YtInfoState}catch{throw new Error("YOUTUBE_JOB_STATE_INVALID")}
 if(state.kind!=="youtube"||typeof state.url!=="string"||!validYoutubeUrl(state.url))throw new Error("YOUTUBE_JOB_STATE_INVALID");
 const option=state.formats.find(x=>x.id===optionId);
 if(!option)throw new Error("INVALID_OPTION");
 const useFilebase=!!env.FILEBASE_ACCESS_KEY&&!!env.FILEBASE_SECRET_KEY;
 const route=optionId==="youtube_audio"?"/get_audio":"/get_video";
 const payload=optionId==="youtube_audio"
  ?{url:state.url,audio_format:"bestaudio",output_format:"mp3",output_filename:"veloza-audio"}
  :{url:state.url,video_format:"bestvideo[height<="+Number(optionId.split("_").pop())+"]",audio_format:"bestaudio",output_format:"mp4",output_filename:"veloza-video"};
 const taskId=await ytCreateTask(env,route,payload);
 const task=await ytWait(env,taskId);
 const base=ytBase(env);
 const fileUrl=new URL(task.file,base);
 if(fileUrl.origin!==new URL(base).origin||!fileUrl.pathname.startsWith("/files/"))throw new Error("YOUTUBE_ENGINE_FILE_URL_INVALID");
 // storeProviderMedia performs the single authenticated fetch, enforces the
 // media-size/type limits, and streams the result into Filebase. Avoid a
 // separate preflight GET here: it downloads the same media twice.
 if(!useFilebase){
  // Free fallback: Render serves completed task files directly for a short
  // retention window. Android starts DownloadManager immediately after this.
  return {downloadUrl:fileUrl.toString(),expiresAt:new Date(Date.now()+10*60*1000).toISOString(),testMode:false,objectKey:null,provider:"yt-dlp-host"};
 }
 const stored=await storeProviderMedia(env,fileUrl.toString(),job.id,option.mimeType,{"X-API-Key":ytKey(env)});
 return {downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:false,objectKey:stored.key,provider:"yt-dlp-host"};
}
function validYoutubeUrl(raw:string){
 try{const u=new URL(raw);return u.protocol==="https:"&&["youtube.com","www.youtube.com","m.youtube.com","youtu.be","music.youtube.com"].some(h=>u.hostname===h||u.hostname.endsWith("."+h))}catch{return false}
}
