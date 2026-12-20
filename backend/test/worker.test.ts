import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/types";

class MemoryDB {
  jobs = new Map<string, any>();
  adminCredential:any=null;
  loginAttempts:any=null;
  providers: Array<{source:string;display_name:string;enabled:number;endpoint?:string|null;authorization_note?:string|null;updated_at?:string}> = [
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
        if(sql.includes("FROM admin_credentials")) return this.adminCredential;
        if(sql.includes("FROM admin_login_attempts")) return this.loginAttempts;
        if(sql.includes("FROM providers")) return this.providers.find(p=>p.source===values[0])||null;
        return null;
      },
      run:async()=>{
        if(sql.startsWith("DELETE FROM admin_login_attempts")) {
          if(this.loginAttempts?.ip_hash===values[0])this.loginAttempts=null;
        } else if(sql.startsWith("INSERT INTO admin_login_attempts")) {
          const [ipHash,timestamp,t1,t2,t3,t4,t5,t6]=values;
          const previous=this.loginAttempts;
          const reset=!previous||timestamp-previous.window_started_at>=900000;
          const attempts=reset?1:previous.attempts+1;
          this.loginAttempts={ip_hash:ipHash,window_started_at:reset?timestamp:previous.window_started_at,attempts,blocked_until:reset?0:(attempts>=5?timestamp+900000:previous.blocked_until)};
        } else if(sql.startsWith("INSERT OR IGNORE INTO admin_credentials")) {
          if(!this.adminCredential)this.adminCredential={password_hash:values[0],salt:values[1],iterations:values[2],updated_at:values[3]};
        } else if(sql.startsWith("UPDATE admin_credentials")) {
          this.adminCredential={password_hash:values[0],salt:values[1],iterations:values[2],updated_at:values[3]};
        } else if(sql.startsWith("INSERT INTO providers")) {
          const [source,display_name,endpoint,enabled,authorization_note,updated_at]=values;
          if(this.providers.some(p=>p.source===source)) throw new Error("duplicate");
          this.providers.push({source,display_name,endpoint,enabled,authorization_note,updated_at});
        } else if(sql.startsWith("INSERT INTO jobs")) {
          const [id,source,input_url,status,provider_job_id,options_json,created_at,updated_at,expires_at]=values;
          this.jobs.set(id,{id,source,input_url,status,provider_job_id,options_json,created_at,updated_at,expires_at});
        } else if(sql.startsWith("UPDATE jobs SET status='failed'")) {
          const [updated_at,id]=values;const job=this.jobs.get(id);if(job)Object.assign(job,{status:"failed",error_code:sql.includes("JOB_CANCELLED")?"JOB_CANCELLED":"JOB_EXPIRED",updated_at});
        } else if(sql.startsWith("UPDATE providers SET endpoint=")) {
          const [endpoint,enabled,authorization_note,updated_at,source]=values;
          const row=this.providers.find(p=>p.source===source);
          if(row)Object.assign(row,{endpoint,enabled,authorization_note,updated_at});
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
  return {DB:new MemoryDB(),ASSETS:{fetch:async()=>new Response("<html>VELOZA ADMIN</html>",{headers:{"content-type":"text/html"}})},TEST_MODE:"true",TEST_MEDIA_URL:"https://media.example.test/sample.mp4",
    ADMIN_PASSWORD:"temporary-bootstrap-password",TOKEN_SECRET:"unit-test-secret-with-at-least-32-characters"} as unknown as Env;
}
describe("VELOZA Worker test-mode job flow",()=>{
  it("creates a TikTok test job, returns options, and delivers the configured sample",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://www.tiktok.com/@demo/video/123"})}),env);
    expect(created.status).toBe(201);
    const data:any=await created.json();
    expect(data.status).toBe("awaiting_selection");
    expect(data.testMode).toBe(true);
    expect(data.options.some((o:any)=>o.id==="test-sample-video")).toBe(true);
    const selected=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId+"/select",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({optionId:"test-sample-video"})}),env);
    expect(selected.status).toBe(200);
    const delivery:any=await selected.json();
    expect(delivery.status).toBe("ready");
    expect(delivery.downloadUrl).toBe("https://media.example.test/sample.mp4");
    const status=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId),env);
    const state:any=await status.json();
    expect(state.status).toBe("ready");
    expect(state.selectedOptionId).toBe("test-sample-video");
  });
  it("cancels a pending job",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://www.tiktok.com/@demo/video/555"})}),env);
    const data:any=await created.json();
    const cancelled=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId+"/cancel",{method:"POST"}),env);
    expect(cancelled.status).toBe(200);expect((await cancelled.json() as any).status).toBe("cancelled");
    const state=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId),env);
    expect((await state.json() as any).status).toBe("cancelled");
  });
  it("fails closed when no test media URL is configured",async()=>{
    const env=testEnv();
    delete (env as any).TEST_MEDIA_URL;
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://www.tiktok.com/@demo/video/789"})}),env);
    const data:any=await created.json();
    const selected=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId+"/select",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({optionId:"test-sample-video"})}),env);
    expect(selected.status).toBe(502);
    expect((await selected.json() as any).error).toBe("TEST_MEDIA_URL_NOT_CONFIGURED");
  });
  it("creates a YouTube test job and rejects unknown provider IDs",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"youtube",url:"https://youtu.be/demo123"})}),env);
    expect(created.status).toBe(201);
    const invalid=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({source:"not-registered",url:"https://youtu.be/demo123"})}),env);
    expect(invalid.status).toBe(400);
  });
  it("expires jobs and blocks selection after expiry",async()=>{
    const env=testEnv();
    const created=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({source:"tiktok",url:"https://www.tiktok.com/@demo/video/456"})}),env);
    const data:any=await created.json();const job=(env.DB as any).jobs.get(data.jobId);job.expires_at="2000-01-01T00:00:00.000Z";
    const selected=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId+"/select",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({optionId:"test-sample-video"})}),env);
    expect(selected.status).toBe(410);expect((await selected.json() as any).error).toBe("JOB_EXPIRED");
    const status=await worker.fetch(new Request("https://veloza.test/v1/jobs/"+data.jobId),env);const state:any=await status.json();
    expect(state.status).toBe("failed");expect(state.errorCode).toBe("JOB_EXPIRED");
  });
  it("serves the administrator dashboard from root and /admin",async()=>{
    const env=testEnv();
    const root=await worker.fetch(new Request("https://veloza.test/"),env);
    expect(root.status).toBe(200);expect(await root.text()).toContain("VELOZA ADMIN");expect(root.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    const admin=await worker.fetch(new Request("https://veloza.test/admin"),env);
    expect(admin.status).toBe(200);expect(admin.headers.get("cache-control")).toBe("no-store");
  });
  it("returns job overview only to an authenticated administrator",async()=>{
    const env=testEnv();
    const denied=await worker.fetch(new Request("https://veloza.test/admin/overview"),env);
    expect(denied.status).toBe(401);
    const login=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"temporary-bootstrap-password"})}),env);
    const session:any=await login.json();
    const response=await worker.fetch(new Request("https://veloza.test/admin/overview",{headers:{authorization:"Bearer "+session.token}}),env);
    expect(response.status).toBe(200);
    const data:any=await response.json();
    expect(data.total).toBe(0);expect(data.recent).toEqual([]);
  });
  it("protects admin configuration and validates provider updates",async()=>{
    const env=testEnv();
    const denied=await worker.fetch(new Request("https://veloza.test/admin/config"),env);
    expect(denied.status).toBe(401);
    const login=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"temporary-bootstrap-password"})}),env);
    const session:any=await login.json();const headers={"content-type":"application/json",authorization:"Bearer "+session.token};
    const bad=await worker.fetch(new Request("https://veloza.test/admin/providers/tiktok",{method:"PUT",headers,body:JSON.stringify({enabled:"yes"})}),env);
    expect(bad.status).toBe(400);
    const testModeWrite=await worker.fetch(new Request("https://veloza.test/admin/providers/tiktok",{method:"PUT",headers,body:JSON.stringify({enabled:true,endpoint:"https://api.example.com",authorizationNote:"authorized"})}),env);
    expect(testModeWrite.status).toBe(200);expect((await testModeWrite.json() as any).enabled).toBe(true);
  });
  it("adds an arbitrary provider through the authenticated admin route and exposes it to job creation",async()=>{
    const env=testEnv();
    const login=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"temporary-bootstrap-password"})}),env);
    const session:any=await login.json();const headers={"content-type":"application/json",authorization:"Bearer "+session.token};
    const added=await worker.fetch(new Request("https://veloza.test/admin/providers",{method:"POST",headers,body:JSON.stringify({websiteUrl:"https://ssstik.io/"})}),env);
    expect(added.status).toBe(201);
    const addedData:any=await added.json();expect(addedData.source).toBe("ssstik-io");expect(addedData.displayName).toBe("ssstik.io");expect(addedData.processingReady).toBe(false);
    const listed=await worker.fetch(new Request("https://veloza.test/v1/providers"),env);
    expect((await listed.json() as any).providers.some((p:any)=>p.source==="ssstik-io")).toBe(true);
    const job=await worker.fetch(new Request("https://veloza.test/v1/jobs",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({source:"ssstik-io",url:"https://www.instagram.com/reel/example/"})}),env);
    expect(job.status).toBe(201);
  });
  it("rate-limits repeated incorrect administrator passwords",async()=>{
    const env=testEnv();
    for(let i=0;i<4;i++){
      const response=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"wrong-password"})}),env);
      expect(response.status).toBe(401);
    }
    const blocked=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"wrong-password"})}),env);
    expect(blocked.status).toBe(429);expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
  it("rejects malformed and oversized admin login bodies",async()=>{
    const env=testEnv();
    const malformed=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:"{"}),env);
    expect(malformed.status).toBe(400);
    const oversized=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"x".repeat(5000)})}),env);
    expect(oversized.status).toBe(413);
  });
  it("protects Filebase object management endpoints",async()=>{
    const env=testEnv();
    const list=await worker.fetch(new Request("https://veloza.test/admin/storage/objects"),env);
    expect(list.status).toBe(401);
    const download=await worker.fetch(new Request("https://veloza.test/admin/storage/download",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({key:"temporary/test.mp4"})}),env);
    expect(download.status).toBe(401);
    const remove=await worker.fetch(new Request("https://veloza.test/admin/storage/delete",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({key:"temporary/test.mp4"})}),env);
    expect(remove.status).toBe(401);
  });
  it("returns health and provider mode",async()=>{
    const env=testEnv();
    const health=await worker.fetch(new Request("https://veloza.test/health"),env);
    expect((await health.json() as any).mode).toBe("test");
    const providers=await worker.fetch(new Request("https://veloza.test/v1/providers"),env);
    expect((await providers.json() as any).providers).toHaveLength(2);
  });
  it("bootstraps admin credentials once and allows password change from dashboard API",async()=>{
    const env=testEnv();
    const login=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"temporary-bootstrap-password"})}),env);
    expect(login.status).toBe(200);const session:any=await login.json();expect(session.token).toBeTruthy();
    expect((env.DB as any).adminCredential.password_hash).not.toBe("temporary-bootstrap-password");
    expect((env.DB as any).adminCredential.iterations).toBe(100000);
    const changed=await worker.fetch(new Request("https://veloza.test/admin/password",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.token},body:JSON.stringify({currentPassword:"temporary-bootstrap-password",newPassword:"a-new-admin-password-123"})}),env);
    expect(changed.status).toBe(200);
    const oldSessionAccess=await worker.fetch(new Request("https://veloza.test/admin/config",{headers:{authorization:"Bearer "+session.token}}),env);
    expect(oldSessionAccess.status).toBe(401);
    const oldLogin=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"temporary-bootstrap-password"})}),env);
    expect(oldLogin.status).toBe(401);
    const newLogin=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"a-new-admin-password-123"})}),env);
    expect(newLogin.status).toBe(200);
  });
  it("rejects weak new admin passwords and incorrect current passwords",async()=>{
    const env=testEnv();
    const login=await worker.fetch(new Request("https://veloza.test/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:"temporary-bootstrap-password"})}),env);
    const session:any=await login.json();
    const weak=await worker.fetch(new Request("https://veloza.test/admin/password",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.token},body:JSON.stringify({currentPassword:"temporary-bootstrap-password",newPassword:"short"})}),env);
    expect(weak.status).toBe(400);
    const wrong=await worker.fetch(new Request("https://veloza.test/admin/password",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.token},body:JSON.stringify({currentPassword:"wrong-password",newPassword:"a-new-admin-password-123"})}),env);
    expect(wrong.status).toBe(401);
  });
});
