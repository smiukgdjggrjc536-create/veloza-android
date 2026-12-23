import type { Env, ProviderOption, Source } from "./types";

type AttemptRecorder=(env:Env,jobId:string,provider:string,started:number,outcome:"success"|"failure",errorCode?:string|null)=>Promise<void>;
type Link={id:string;url:string;mimeType:string};
const roots={
 boxland:["boxland.app"],
 tikultra:["tiktokcdn.com","tiktokcdn-us.com","tiktokcdn-eu.com","tiktokcdn-in.com","tiktokcdn-alisg.com","tiktokcdn-alisg1.com","tiktokcdn-eu1.com"]
};
function safeMediaUrl(value:unknown,allowed:string[]):value is string{
 if(typeof value!=="string"||value.length>4096)return false;
 try{
  const u=new URL(value),host=u.hostname.toLowerCase();
  return u.protocol==="https:"&&!u.username&&!u.password&&!/^[0-9.]+$/.test(host)&&
   !host.includes(":")&&!["localhost"].includes(host)&&
   allowed.some(root=>host===root||host.endsWith("."+root));
 }catch{return false}
}
function option(id:string,label:string,mimeType:string,size:unknown,url:unknown,allowed:string):{option:ProviderOption;link:Link}|null{
 const hosts=roots[allowed as keyof typeof roots];
 if(!safeMediaUrl(url,hosts))return null;
 const n=Number(size),estimatedBytes=Number.isSafeInteger(n)&&n>=0?n:null;
 return {option:{id,label,mimeType,estimatedBytes},link:{id,url,mimeType}};
}
function errorCode(status:number){return status===401? "PROVIDER_AUTH_FAILED":status===429?"PROVIDER_RATE_LIMITED":status>=500?"PROVIDER_UPSTREAM_ERROR":"PROVIDER_REJECTED";}
async function call(url:string,key:string,provider:string){
 const headers:Record<string,string>={"accept":"application/json",[provider==="boxland"?"X-API-Key":"x-api-key"]:key};
 if(provider==="tikultra")headers["X-Compliance-Mode"]="strict-logged-off";
 const response=await fetch(url,{headers,redirect:"manual",signal:AbortSignal.timeout(20000)});
 if(response.status>=300&&response.status<400)throw new Error("PROVIDER_REDIRECT_BLOCKED");
 if(!response.ok)throw new Error(errorCode(response.status));
 return await response.json() as any;
}
export async function resolveBuiltinTikTok(env:Env,inputUrl:string,jobId:string,record:AttemptRecorder){
 let parsed:URL;try{parsed=new URL(inputUrl)}catch{throw new Error("INVALID_SOURCE_URL")}
 if(!["tiktok.com","www.tiktok.com","vm.tiktok.com","vt.tiktok.com","m.tiktok.com"].includes(parsed.hostname.toLowerCase())&&!parsed.hostname.toLowerCase().endsWith(".tiktok.com"))throw new Error("SOURCE_HOST_NOT_SUPPORTED");
 const providers=[
  {id:"boxland",name:"Boxland",key:env.BOXLAND_API_KEY as string|undefined},
  {id:"tikultra",name:"TikUltra",key:env.TIKULTRA_API_KEY as string|undefined}
 ].filter(p=>!!p.key);
 if(!providers.length)throw new Error("PROVIDER_NOT_CONFIGURED");
 const failures:string[]=[];
 for(const p of providers){
  const started=Date.now();
  try{
   let options:ProviderOption[]=[],links:Link[]=[];
   if(p.id==="boxland"){
    const endpoint=new URL("https://boxland.app/api/v1/video/info");
    endpoint.searchParams.set("url",inputUrl);
    const data=await call(endpoint.toString(),p.key!,"boxland");
    if(data?.type==="photos")throw new Error("PROVIDER_PHOTO_POST_UNSUPPORTED");
    const formats=Array.isArray(data?.formats)?data.formats:[];
    for(const [i,f] of formats.slice(0,20).entries()){
     const kind=String(f?.kind||"video"),ext=String(f?.ext||"mp4").toLowerCase();
     const mime=kind==="audio"?(ext==="mp3"?"audio/mpeg":ext==="m4a"?"audio/mp4":"audio/"+ext):(ext==="mp4"?"video/mp4":"video/"+ext);
     const id="boxland_"+String(f?.id??i).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,60);
     const item=option(id,String(f?.label||"Download"),mime,f?.size,f?.download_url,"boxland");
     if(item){options.push(item.option);links.push(item.link)}
    }
   }else{
    const endpoint=new URL("https://api.tikultra.com/v1/video/no-watermark");
    endpoint.searchParams.set("url",inputUrl);
    const data=await call(endpoint.toString(),p.key!,"tikultra");
    const media=data?.download_url||data?.play_url_no_watermark;
    const item=option("tikultra_no_watermark","No watermark","video/mp4",null,media,"tikultra");
    if(item){options.push(item.option);links.push(item.link)}
   }
   if(!options.length)throw new Error("PROVIDER_NO_VALID_OPTIONS");
   await record(env,jobId,p.id,started,"success");
   return {status:"ready",providerJobId:JSON.stringify({providerId:p.id,providerName:p.name,links,downloadHosts:roots[p.id as keyof typeof roots]}),options,testMode:false};
  }catch(e){
   const code=e instanceof Error?(e.name==="TimeoutError"?"PROVIDER_TIMEOUT":e.name==="TypeError"?"PROVIDER_NETWORK_ERROR":e.message):"PROVIDER_FAILED";
   await record(env,jobId,p.id,started,"failure",code);
   failures.push(code);
  }
 }
 throw new Error(failures[failures.length-1]||"ALL_PROVIDERS_FAILED");
}
