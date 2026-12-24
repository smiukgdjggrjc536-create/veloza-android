import type {Env,ProviderOption,Source} from "./types";
import {allowedEndpoint,isTestMode,validDeliveryUrl} from "./security";
import { storeProviderMedia } from "./storage";

const MAX_YOUTUBE_MEDIA_BYTES = 1024 * 1024 * 1024;

export async function getProvider(env:Env,source:Source){return env.DB.prepare("SELECT source,display_name,endpoint,enabled,authorization_note FROM providers WHERE source=?").bind(source).first<any>();}

const testOptions:ProviderOption[]=[
{id:"test-sample-video",label:"Test sample video · MP4 · SAMPLE ONLY",mimeType:"video/mp4",estimatedBytes:null}];

function normalizeOptions(raw:any[],source:Source):ProviderOption[]{
 const options=raw
  .filter((o:any)=>typeof o.id==="string"&&typeof o.label==="string"&&o.id.length<=100&&o.label.length<=120)
  .map((o:any)=>({
   id:o.id,
   label:o.label,
   mimeType:typeof o.mimeType==="string"?o.mimeType:"application/octet-stream",
   estimatedBytes:Number.isSafeInteger(o.estimatedBytes)&&o.estimatedBytes>=0?o.estimatedBytes:null
  }));
 // Reject formats whose provider-reported size exceeds the supported YouTube limit.
 return source==="youtube"
  ? options.filter(o=>o.estimatedBytes===null||o.estimatedBytes<=MAX_YOUTUBE_MEDIA_BYTES)
  : options;
}

export async function resolveJob(env:Env,source:Source,inputUrl:string,jobId:string){
 if(isTestMode(env))return{status:"ready",providerJobId:"test:"+jobId,options:testOptions,testMode:true};
 const p=await getProvider(env,source);if(!p?.enabled||!p.endpoint)return null;
 const endpoint=allowedEndpoint(p.endpoint,env);
 const response=await fetch(endpoint,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),headers:{"content-type":"application/json"},body:JSON.stringify({url:inputUrl,jobId})});
 if(!response.ok)throw new Error("PROVIDER_UNAVAILABLE");const data=await response.json<any>();
 if(data.status!=="ready"||!Array.isArray(data.options)||data.options.length>20)throw new Error("INVALID_PROVIDER_RESPONSE");
 const options=normalizeOptions(data.options,source);
 if(!options.length)throw new Error("EMPTY_PROVIDER_OPTIONS");
 return{status:"ready",providerJobId:typeof data.providerJobId==="string"?data.providerJobId:null,options,testMode:false};
}

export async function selectOption(env:Env,source:Source,job:any,optionId:string){
 const savedOptions=JSON.parse(job.options_json||"[]") as ProviderOption[];
 const selected=savedOptions.find(o=>o.id===optionId);
 if(!selected)throw new Error("INVALID_OPTION");
 if(source==="youtube"&&selected.estimatedBytes!==null&&selected.estimatedBytes>MAX_YOUTUBE_MEDIA_BYTES)throw new Error("MEDIA_SIZE_UNSUPPORTED");

 if(isTestMode(env)&&String(job.provider_job_id||"").startsWith("test:")){
  const sample=env.TEST_MEDIA_URL;
  if(typeof sample!=="string"||!sample.trim())throw new Error("TEST_MEDIA_URL_NOT_CONFIGURED");
  if(!validDeliveryUrl(sample,env))throw new Error("INVALID_DELIVERY_URL");
  // YouTube files are downloaded by Android Download Manager directly. This avoids
  // copying large media through the Worker and the single-PUT object-storage limit.
  if(source==="youtube")return{downloadUrl:sample,expiresAt:new Date(Date.now()+600000).toISOString(),testMode:true};
  if(env.FILEBASE_ACCESS_KEY&&env.FILEBASE_SECRET_KEY){
   const stored=await storeProviderMedia(env,sample,job.id,"video/mp4");
   return{downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:true,objectKey:stored.key};
  }
  return{downloadUrl:sample,expiresAt:new Date(Date.now()+600000).toISOString(),testMode:true};
 }

 const p=await getProvider(env,source);if(!p?.enabled||!p.endpoint||!job.provider_job_id)throw new Error("PROVIDER_NOT_READY");
 const endpoint=allowedEndpoint(p.endpoint,env)+"/select";
 const r=await fetch(endpoint,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),headers:{"content-type":"application/json"},body:JSON.stringify({providerJobId:job.provider_job_id,optionId,jobId:job.id})});
 if(!r.ok)throw new Error("PROVIDER_SELECTION_FAILED");const result=await r.json<any>();
 if(typeof result.downloadUrl!=="string"||!validDeliveryUrl(result.downloadUrl,env))throw new Error("INVALID_DELIVERY_URL");

 // For YouTube, return the provider's validated HTTPS media URL to Android.
 // Android Download Manager streams it to Downloads and shows native progress/notifications.
 // Do not proxy or re-upload the media through Cloudflare Workers/Filebase.
 if(source==="youtube"){
  const expiresAt=typeof result.expiresAt==="string"&&Number.isFinite(Date.parse(result.expiresAt))
   ? result.expiresAt
   : new Date(Date.now()+10*60*1000).toISOString();
  return{downloadUrl:new URL(result.downloadUrl).toString(),expiresAt,testMode:false};
 }

 const stored = await storeProviderMedia(env,new URL(result.downloadUrl).toString(),job.id,typeof result.mimeType==="string"?result.mimeType:"application/octet-stream");
 return{downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:false,objectKey:stored.key};
}
