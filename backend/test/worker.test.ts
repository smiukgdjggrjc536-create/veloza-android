import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/types";

class MemoryDB {
  jobs = new Map<string, any>();
  providers = [
    {source:"tiktok",display_name:"TikTok",enabled:0},
    {source:"youtube",display_name:"YouTube",enabled:0}
  ];
  prepare(sql:string) {
    let values:any[]=[];
    const statement={
      bind:(...args:any[])=>{values=args;return statement;},
      all:async()=>{
        if(sql.includes("FROM providers")) return {results:this.providers};
        return {results:[]};
      },
      first:async()=>{
        if(sql.includes("FROM jobs WHERE id=?")) return this.jobs.get(values[0])||null;
        if(sql.includes("FROM providers")) return this.providers.find(p=>p.source===values[0])||null;
        return null;
      },
      run:async()=>{
        if(sql.startsWith("INSERT INTO jobs")) {
          const [id,source,input_url,status,provider_job_id,options_json,created_at,updated_at,expires_at]=values;
          this.jobs.set(id,{id,source,input_url,status,provider_job_id,options_json,created_at,updated_at,expires_at});
        } else if(sql.startsWith("UPDATE jobs SET status='failed'")) {
          const [updated_at,id]=values;const job=this.jobs.get(id);if(job)Object.assign(job,{status:"failed",error_code:"JOB_EXPIRED",updated_at});
        } else if(sql.startsWith("UPDATE jobs SET status='ready'")) {
          const [selected_option_id,result_url,updated_at,id]=values;
          const job=this.jobs.get(id);
          if(job) Object.assign(job,{status:"ready",selected_option_id,result_url,updated_at});
        }
        return {success:true,meta:{changes:1}};
      }
    };
    return statement;
  }
}
function testEnv() {
  return {DB:new MemoryDB(),TEST_MODE:"true",TEST_MEDIA_URL:"https://media.example.test/sample.mp4",
    ADMIN_PASSWORD:"test-password",TOKEN_SECRET:"unit-test-secret-with-at-least-32-characters"} as unknown as Env;
}
describe("VELOZA Worker test-mode job flow",()=>{
  it("creates a TikTok test job, returns options, and delivers the selected sample",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://www.tiktok.com/@demo/video/123"})}),env);
    expect(created.status).toBe(201);
    const data:any=await created.json();
    expect(data.status).toBe("awaiting_selection");
    expect(data.testMode).toBe(true);
    expect(data.options.some((o:any)=>o.id==="test-1080-mp4")).toBe(true);
    const selected=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId+"/select",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({optionId:"test-1080-mp4"})}),env);
    expect(selected.status).toBe(200);
    const delivery:any=await selected.json();
    expect(delivery.status).toBe("ready");
    expect(delivery.downloadUrl).toBe("https://media.example.test/sample.mp4");
    const status=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId),env);
    const state:any=await status.json();
    expect(state.status).toBe("ready");
    expect(state.selectedOptionId).toBe("test-1080-mp4");
  });
  it("creates a YouTube test job and rejects source mismatch",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"youtube",url:"https://youtu.be/demo123"})}),env);
    expect(created.status).toBe(201);
    const invalid=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://youtu.be/demo123"})}),env);
    expect(invalid.status).toBe(400);
  });
  it("expires jobs and blocks selection after expiry",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://www.tiktok.com/@demo/video/456"})}),env);
    const data:any=await created.json();const job=(env.DB as any).jobs.get(data.jobId);job.expires_at="2000-01-01T00:00:00.000Z";
    const selected=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId+"/select",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({optionId:"test-1080-mp4"})}),env);
    expect(selected.status).toBe(410);expect((await selected.json() as any).error).toBe("JOB_EXPIRED");
    const status=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId),env);const state:any=await status.json();
    expect(state.status).toBe("failed");expect(state.errorCode).toBe("JOB_EXPIRED");
  });
  it("returns health and provider mode",async()=>{
    const env=testEnv();
    const health=await worker.fetch(new Request("https://veloza.test/health"),env);
    expect((await health.json() as any).mode).toBe("test");
    const providers=await worker.fetch(new Request("https://veloza.test/v1/providers"),env);
    expect((await providers.json() as any).providers).toHaveLength(2);
  });
});
