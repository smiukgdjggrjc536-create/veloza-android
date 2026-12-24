import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveJob, selectOption } from "../src/providers";
import type { Env } from "../src/types";

class DB {
  attempts:any[]=[];
  prepare(sql:string){
    let values:any[]=[];
    const stmt:any={bind:(...v:any[])=>{values=v;return stmt;},run:async()=>{if(sql.includes("provider_attempts"))this.attempts.push(values);return{success:true,meta:{changes:1}};}};
    return stmt;
  }
}
const env=(extra:Record<string,unknown>={})=>({DB:new DB(),TEST_MODE:"false",FASTSAVER_API_KEY:"unit-test-key",...extra}) as unknown as Env;
afterEach(()=>vi.unstubAllGlobals());

describe("FastSaver provider",()=>{
  it("resolves TikTok media through FastSaver and uses its download URL",async()=>{
    const fetchMock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(String(input)).toContain("api.fastsaver.io/v1/fetch?url=");
      expect((init?.headers as Headers).get("X-Api-Key")).toBe("unit-test-key");
      return new Response(JSON.stringify({ok:true,download_url:"https://cdn.example.com/video.mp4"}),{status:200});
    });
    vi.stubGlobal("fetch",fetchMock);
    const result=await resolveJob(env(),"tiktok","https://www.tiktok.com/@demo/video/123","job-1");
    expect(result?.options).toHaveLength(1);
    const job={id:"job-1",provider_job_id:result!.providerJobId};
    const selected=await selectOption(env(),"tiktok",job,result!.options[0].id);
    expect(selected.downloadUrl).toBe("https://cdn.example.com/video.mp4");
  });

  it("resolves YouTube formats and requests the selected format",async()=>{
    const fetchMock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      if(String(input).includes("/youtube/info"))return new Response(JSON.stringify({ok:true,formats:[{type:"video",format:"720p",filesize:12345}]}),{status:200});
      expect(String(input)).toContain("/youtube/download");
      expect(JSON.parse(String(init?.body))).toEqual({url:"https://youtu.be/abc123",format:"720p"});
      return new Response(JSON.stringify({ok:true,download_url:"https://media.example.com/final.mp4"}),{status:200});
    });
    vi.stubGlobal("fetch",fetchMock);
    const result=await resolveJob(env(),"youtube","https://youtu.be/abc123","job-2");
    expect(result?.options[0].label).toBe("Video · 720p");
    const selected=await selectOption(env(),"youtube",{id:"job-2",provider_job_id:result!.providerJobId},result!.options[0].id);
    expect(selected.downloadUrl).toBe("https://media.example.com/final.mp4");
  });

  it("fails closed without the FastSaver secret",async()=>{
    await expect(resolveJob(env({FASTSAVER_API_KEY:undefined}),"tiktok","https://www.tiktok.com/@demo/video/123","job-3")).rejects.toThrow("FASTSAVER_SECRET_NOT_CONFIGURED");
  });
});
