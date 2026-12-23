import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveJob, selectOption, testProvider } from "../src/providers";
import type { Env } from "../src/types";

const row=(overrides:Record<string,unknown>={})=>({
 id:"provider-a",name:"Example API",source:"tiktok",endpoint:"https://api.example.com/resolve",method:"GET",
 request_json:JSON.stringify({urlLocation:"query",urlParameter:"url",staticParams:{client:"veloza"}}),
 auth_header_name:"X-API-Key",secret_env_name:"PROVIDER_TEST_KEY",options_path:"data.formats",
 id_path:"format_id",label_path:"quality",mime_type_path:"mime",size_path:"size",
 download_url_path:"download",url_hosts_json:'["tiktok.com","vm.tiktok.com"]',
 download_hosts_json:'["cdn.example.com"]',priority:100,enabled:1,created_at:"2026-01-01",updated_at:"2026-01-01",
 ...overrides
});
class DB {
 providers:any[];attempts:any[]=[];
 constructor(providers:any[]=[]){this.providers=providers}
 prepare(sql:string){
  let values:any[]=[];
  const stmt:any={
   bind:(...v:any[])=>{values=v;return stmt},
   all:async()=>({results:sql.includes("provider_integrations")?this.providers:[]}),
   first:async()=>sql.includes("provider_integrations")?this.providers.find(p=>p.id===values[0])||null:null,
   run:async()=>{if(sql.includes("INSERT INTO provider_attempts"))this.attempts.push(values);return{success:true,meta:{changes:1}}}
  };return stmt;
 }
}
const env=(providers:any[]=[],extra:Record<string,unknown>={})=>({DB:new DB(providers),TEST_MODE:"false",PROVIDER_TEST_KEY:"secret-test-value",...extra}) as unknown as Env;
const sample="https://www.tiktok.com/@demo/video/123";
const data={data:{formats:[
 {format_id:"hd",quality:"1080p",mime:"video/mp4",size:1024,download:"https://cdn.example.com/video/hd.mp4"},
 {format_id:"audio",quality:"Audio",mime:"audio/mpeg",size:256,download:"https://cdn.example.com/audio/audio.mp3"}
]}};
afterEach(()=>vi.unstubAllGlobals());

describe("generic dynamic provider engine",()=>{
 it("maps actual provider response using configured paths and secret reference",async()=>{
  const fetchMock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(input)).toContain("api.example.com/resolve?client=veloza&url=");
   expect((init?.headers as Record<string,string>)["X-API-Key"]).toBe("secret-test-value");
   return new Response(JSON.stringify(data),{status:200,headers:{"content-type":"application/json"}});
  });
  vi.stubGlobal("fetch",fetchMock);
  const e=env([row()]);
  const result=await resolveJob(e,"tiktok",sample,"job-1");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result?.options).toHaveLength(2);
  expect(result?.options[0]).toMatchObject({id:"provider-a_hd",label:"1080p",mimeType:"video/mp4",estimatedBytes:1024});
  expect(JSON.parse(result!.providerJobId!).providerId).toBe("provider-a");
  expect((e.DB as any).attempts).toHaveLength(1);
 });

 it("tries the next enabled provider when the first priority provider fails",async()=>{
  const first=row({id:"first",name:"First",priority:1});
  const second=row({id:"second",name:"Second",priority:2});
  const fetchMock=vi.fn(async(input:RequestInfo|URL)=>String(input).includes("api.example.com")
   ?new Response("{}",{status:503})
   :new Response(JSON.stringify(data),{status:200}));
  const secondProvider=row({id:"second",endpoint:"https://backup.example.net/resolve",download_hosts_json:'["cdn.example.com"]'});
  vi.stubGlobal("fetch",fetchMock);
  const e=env([first,secondProvider]);
  const result=await resolveJob(e,"tiktok",sample,"job-2");
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(JSON.parse(result!.providerJobId!).providerId).toBe("second");
  expect((e.DB as any).attempts).toHaveLength(3);
 });

 it("fails closed when no enabled provider is configured",async()=>{
  await expect(resolveJob(env([]),"tiktok",sample,"job-3")).rejects.toThrow("PROVIDER_NOT_CONFIGURED");
 });

 it("returns only the selected, allowlisted HTTPS media URL",async()=>{
  const job={id:"job-4",provider_job_id:JSON.stringify({providerId:"provider-a",providerName:"Example",downloadHosts:["cdn.example.com"],links:[{id:"provider-a_hd",url:"https://cdn.example.com/video.mp4",mimeType:"video/mp4"}]})};
  const result=await selectOption(env([row()],{FILEBASE_ACCESS_KEY:undefined,FILEBASE_SECRET_KEY:undefined}),"tiktok",job,"provider-a_hd");
  expect(result.downloadUrl).toBe("https://cdn.example.com/video.mp4");
  await expect(selectOption(env([row()]),"tiktok",job,"bad-option")).rejects.toThrow("INVALID_OPTION");
  const unsafe={...job,provider_job_id:JSON.stringify({providerId:"provider-a",downloadHosts:["cdn.example.com"],links:[{id:"bad",url:"https://127.0.0.1/private",mimeType:"video/mp4"}]})};
  await expect(selectOption(env([row()]),"tiktok",unsafe,"bad")).rejects.toThrow("INVALID_OPTION");
 });

 it("performs a real provider API test with a supplied public TikTok sample URL",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify(data),{status:200})));
  const result=await testProvider(env([row()]),"provider-a",sample);
  expect(result.ok).toBe(true);expect(result.optionsCount).toBe(2);
 });
});
