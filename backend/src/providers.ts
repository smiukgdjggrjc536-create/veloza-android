import type {Env,ProviderOption,Source} from "./types";
import {allowedEndpoint,isTestMode,validDeliveryUrl} from "./security";
import { storeProviderMedia } from "./storage";
export async function getProvider(env:Env,source:Source){return env.DB.prepare("SELECT source,display_name,endpoint,enabled,authorization_note FROM providers WHERE source=?").bind(source).first<any>();}
const testOptions:ProviderOption[]=[
{id:"test-1080-mp4",label:"1080p · MP4 · TEST SAMPLE",mimeType:"video/mp4",estimatedBytes:2500000},
{id:"test-720-mp4",label:"720p · MP4 · TEST SAMPLE",mimeType:"video/mp4",estimatedBytes:1400000},
{id:"test-audio-m4a",label:"Audio · M4A · TEST SAMPLE",mimeType:"audio/mp4",estimatedBytes:350000}];
export async function resolveJob(env:Env,source:Source,inputUrl:string,jobId:string){
 if(isTestMode(env))return{status:"ready",providerJobId:"test:"+jobId,options:testOptions,testMode:true};
 const p=await getProvider(env,source);if(!p?.enabled||!p.endpoint)return null;
 const endpoint=allowedEndpoint(p.endpoint,env);
 const response=await fetch(endpoint,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),headers:{"content-type":"application/json"},body:JSON.stringify({url:inputUrl,jobId})});
 if(!response.ok)throw new Error("PROVIDER_UNAVAILABLE");const data=await response.json<any>();
 if(data.status!=="ready"||!Array.isArray(data.options)||data.options.length>20)throw new Error("INVALID_PROVIDER_RESPONSE");
 const options=data.options.filter((o:any)=>typeof o.id==="string"&&typeof o.label==="string"&&o.id.length<=100&&o.label.length<=120).map((o:any)=>({id:o.id,label:o.label,mimeType:typeof o.mimeType==="string"?o.mimeType:"application/octet-stream",estimatedBytes:Number.isSafeInteger(o.estimatedBytes)&&o.estimatedBytes>=0?o.estimatedBytes:null}));
 if(!options.length)throw new Error("EMPTY_PROVIDER_OPTIONS");return{status:"ready",providerJobId:typeof data.providerJobId==="string"?data.providerJobId:null,options,testMode:false};
}
export async function selectOption(env:Env,source:Source,job:any,optionId:string){
 if(isTestMode(env)&&String(job.provider_job_id||"").startsWith("test:")){
  const sample=(env.TEST_MEDIA_URL||"https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4").trim();
  if(typeof sample!=="string"||!sample.trim())throw new Error("TEST_MEDIA_URL_NOT_CONFIGURED");
  if(!validDeliveryUrl(sample,env))throw new Error("INVALID_DELIVERY_URL");
  const stored=await storeProviderMedia(env,sample,job.id,"video/mp4");
  return{downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:true,objectKey:stored.key};
 }
 const p=await getProvider(env,source);if(!p?.enabled||!p.endpoint||!job.provider_job_id)throw new Error("PROVIDER_NOT_READY");
 const endpoint=allowedEndpoint(p.endpoint,env)+"/select";
 const r=await fetch(endpoint,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),headers:{"content-type":"application/json"},body:JSON.stringify({providerJobId:job.provider_job_id,optionId,jobId:job.id})});
 if(!r.ok)throw new Error("PROVIDER_SELECTION_FAILED");const result=await r.json<any>();
 if(typeof result.downloadUrl!=="string"||!validDeliveryUrl(result.downloadUrl,env))throw new Error("INVALID_DELIVERY_URL");
 const stored = await storeProviderMedia(env,new URL(result.downloadUrl).toString(),job.id,typeof result.mimeType==="string"?result.mimeType:"application/octet-stream");
 return{downloadUrl:stored.downloadUrl,expiresAt:stored.expiresAt,testMode:false,objectKey:stored.key};
}
