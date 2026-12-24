import "./polyfills";
import type { Env, Source } from "./types";
import { json, now, makeId, makeToken, validToken, readJson, validSourceUrl, isTestMode, hashAdminPassword, verifyAdminPassword, hmac } from "./security";
import { resolveJob, selectOption, getFastSaverSourceScope, setFastSaverSourceScope, listFastSaverAccountStatus, updateFastSaverAccount } from "./providers";
import { checkStorage, deleteStoredObject, listTemporaryObjects, getStorageSummary, createAdminDownloadUrl, uploadAdminFile } from "./storage";
import { testGemini, testBrowser } from "./automation";
import { providerAdminRoutes } from "./provider-admin";
const sourceOk=(s:string):s is Source=>/^[a-z0-9][a-z0-9_-]{1,39}$/.test(s);
const PUBLIC_JOB_LIMIT_PER_MINUTE=60;
async function enforcePublicJobRateLimit(req:Request,env:Env){
  const ip=req.headers.get("cf-connecting-ip")||"unknown";
  const ipHash=await hmac(env.TOKEN_SECRET,"public-job:"+ip);
  const windowStart=Math.floor(Date.now()/60000)*60000;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS public_job_rate_limits (ip_hash TEXT PRIMARY KEY, window_start INTEGER NOT NULL, request_count INTEGER NOT NULL)").run();
  await env.DB.prepare(`INSERT INTO public_job_rate_limits(ip_hash,window_start,request_count) VALUES(?,?,1)
    ON CONFLICT(ip_hash) DO UPDATE SET
    request_count=CASE WHEN excluded.window_start<>public_job_rate_limits.window_start THEN 1 ELSE public_job_rate_limits.request_count+1 END,
    window_start=excluded.window_start`).bind(ipHash,windowStart).run();
  const row=await env.DB.prepare("SELECT request_count FROM public_job_rate_limits WHERE ip_hash=?").bind(ipHash).first<any>();
  if(Number(row?.request_count||0)>PUBLIC_JOB_LIMIT_PER_MINUTE){
    return new Response(JSON.stringify({error:"TOO_MANY_REQUESTS",message:"Please wait a moment and try again."}),{
      status:429,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","retry-after":"60"}
    });
  }
  return null;
}
async function recordAdminLoginFailure(env:Env,ipHash:string){
  const timestamp=Date.now();
  await env.DB.prepare(`INSERT INTO admin_login_attempts(ip_hash,window_started_at,attempts,blocked_until) VALUES(?,?,1,0)
    ON CONFLICT(ip_hash) DO UPDATE SET
    attempts=CASE WHEN ?-admin_login_attempts.window_started_at>=900000 THEN 1 ELSE admin_login_attempts.attempts+1 END,
    window_started_at=CASE WHEN ?-admin_login_attempts.window_started_at>=900000 THEN ? ELSE admin_login_attempts.window_started_at END,
    blocked_until=CASE WHEN ?-admin_login_attempts.window_started_at>=900000 THEN 0 WHEN admin_login_attempts.attempts+1>=5 THEN ?+900000 ELSE admin_login_attempts.blocked_until END`)
    .bind(ipHash,timestamp,timestamp,timestamp,timestamp,timestamp,timestamp).run();
}
async function adminRoutes(req:Request,env:Env,url:URL) {
  if(url.pathname==="/admin/login"&&req.method==="POST") {
    const body=await readJson(req,4096);
    if(typeof body.password!=="string"||body.password.length>256) return json({error:"INVALID_CREDENTIALS"},401);
    if(typeof env.TOKEN_SECRET!=="string"||env.TOKEN_SECRET.length<32) return json({error:"TOKEN_SECRET_MUST_BE_AT_LEAST_32_CHARACTERS"},503);
    const ip=req.headers.get("cf-connecting-ip")||"unknown";
    const ipHash=await crypto.subtle.sign("HMAC",await crypto.subtle.importKey("raw",new TextEncoder().encode(env.TOKEN_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]),new TextEncoder().encode("admin-login:"+ip));
    const ipKey=btoa(String.fromCharCode(...new Uint8Array(ipHash))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
    const rate=await env.DB.prepare("SELECT blocked_until FROM admin_login_attempts WHERE ip_hash=?").bind(ipKey).first<any>();
    if(rate&&Number(rate.blocked_until)>Date.now()) return new Response(JSON.stringify({error:"LOGIN_RATE_LIMITED"}),{status:429,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","retry-after":String(Math.ceil((Number(rate.blocked_until)-Date.now())/1000))}});
    const stored=await env.DB.prepare("SELECT password_hash,salt,iterations FROM admin_credentials WHERE id=1").first<any>();
    if(stored) {
      if(!await verifyAdminPassword(body.password,stored)) {
        await recordAdminLoginFailure(env,ipKey);
        const updated=await env.DB.prepare("SELECT blocked_until FROM admin_login_attempts WHERE ip_hash=?").bind(ipKey).first<any>();
        if(Number(updated?.blocked_until)>Date.now())return new Response(JSON.stringify({error:"LOGIN_RATE_LIMITED"}),{status:429,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","retry-after":String(Math.ceil((Number(updated.blocked_until)-Date.now())/1000))}});
        return json({error:"INVALID_CREDENTIALS"},401);
      }
    } else {
      if(!env.ADMIN_PASSWORD||body.password!==env.ADMIN_PASSWORD) {
        await recordAdminLoginFailure(env,ipKey);
        const updated=await env.DB.prepare("SELECT blocked_until FROM admin_login_attempts WHERE ip_hash=?").bind(ipKey).first<any>();
        if(Number(updated?.blocked_until)>Date.now())return new Response(JSON.stringify({error:"LOGIN_RATE_LIMITED"}),{status:429,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","retry-after":String(Math.ceil((Number(updated.blocked_until)-Date.now())/1000))}});
        return json({error:"INVALID_CREDENTIALS"},401);
      }
      const hashed=await hashAdminPassword(body.password);
      await env.DB.prepare("INSERT OR IGNORE INTO admin_credentials(id,password_hash,salt,iterations,updated_at) VALUES(1,?,?,?,?)")
        .bind(hashed.passwordHash,hashed.salt,hashed.iterations,now()).run();
      const bootstrapped=await env.DB.prepare("SELECT password_hash,salt,iterations FROM admin_credentials WHERE id=1").first<any>();
      if(!bootstrapped||!await verifyAdminPassword(body.password,bootstrapped)) return json({error:"ADMIN_BOOTSTRAP_CONFLICT"},409);
    }
    await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?").bind(ipKey).run();
    const credential=await env.DB.prepare("SELECT updated_at FROM admin_credentials WHERE id=1").first<any>();
    if(!credential?.updated_at)return json({error:"ADMIN_CREDENTIAL_NOT_FOUND"},503);
    const token=await makeToken(env,credential.updated_at);
    const response=json({ok:true,token});
    response.headers.append("set-cookie",`veloza_admin_session=${token}; Path=/; Max-Age=14400; HttpOnly; Secure; SameSite=Strict`);
    return response;
  }
  if(url.pathname==="/admin/logout"&&req.method==="POST") { const response=json({ok:true}); response.headers.append("set-cookie","veloza_admin_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict"); return response; }
  if(!await validToken(env,req)) return json({error:"UNAUTHORIZED"},401);
  if(url.pathname==="/admin/provider-manager"&&req.method==="GET"){
    const assetUrl=new URL("/provider-manager.html",req.url);
    return env.ASSETS.fetch(new Request(assetUrl,req));
  }
  if(url.pathname==="/admin/engine/accounts"&&req.method==="GET"){
    try{return json({accounts:await listFastSaverAccountStatus(env),maxAccounts:7})}catch(e){return json({error:e instanceof Error?e.message:"ACCOUNT_LIST_FAILED"},502)}
  }
  const accountMatch=url.pathname.match(/^\/admin\/engine\/accounts\/(FASTSAVER_API_KEY(?:_[2-7])?)$/);
  if(accountMatch&&req.method==="PUT"){
    try{await updateFastSaverAccount(env,accountMatch[1],await readJson(req,2048));return json({ok:true})}catch(e){return json({error:e instanceof Error?e.message:"ACCOUNT_UPDATE_FAILED"},400)}
  }
  if(url.pathname==="/admin/engine/accounts/usage"&&req.method==="GET"){
    const rows=await env.DB.prepare("SELECT secret_name,job_id,source,action,credits,outcome,created_at FROM fastsaver_usage ORDER BY created_at DESC LIMIT 100").all<any>();
    return json({usage:rows.results||[]});
  }
  const providerAdminResponse=await providerAdminRoutes(req,env,url);
  if(providerAdminResponse)return providerAdminResponse;
  if(url.pathname==="/admin/engine/provider-config"&&req.method==="GET"){
    return json({provider:"FastSaverAPI",sourceScope:await getFastSaverSourceScope(env),configured:!!env.FASTSAVER_API_KEY});
  }
  if(url.pathname==="/admin/engine/provider-config"&&req.method==="PUT"){
    const body=await readJson(req,2048),scope=String(body.sourceScope||"");
    if(!["youtube","tiktok","mixed"].includes(scope))return json({error:"INVALID_SOURCE_SCOPE"},400);
    await setFastSaverSourceScope(env,scope as "youtube"|"tiktok"|"mixed");
    return json({ok:true,provider:"FastSaverAPI",sourceScope:scope});
  }
  if(url.pathname==="/admin/session"&&req.method==="GET") return json({ok:true,authenticated:true});
  if(url.pathname==="/admin/automation"&&req.method==="GET") return json({gemini:{configured:!!env.GEMINI_API_KEY,model:env.GEMINI_MODEL||"gemini-3.5-flash-lite"},browser:{configured:!!env.BROWSER,engine:"Cloudflare Browser Run / Playwright"},schedule:{task:"Temporary media cleanup and log retention",cron:"*/15 * * * *",configured:true},adapters:[]});
  if(url.pathname==="/admin/automation/runs"&&req.method==="GET") { const rows=await env.DB.prepare("SELECT id,task_name,status,started_at,finished_at,details_json,error_code FROM automation_runs ORDER BY started_at DESC LIMIT 30").all<any>(); return json({runs:rows.results||[]}); }
  if(url.pathname==="/admin/automation/logs"&&req.method==="GET") { const [errors,attempts]=await Promise.all([env.DB.prepare("SELECT job_id,source,error_code,created_at FROM job_errors ORDER BY created_at DESC LIMIT 30").all<any>(),env.DB.prepare("SELECT job_id,provider,outcome,error_code,started_at,duration_ms FROM provider_attempts ORDER BY started_at DESC LIMIT 30").all<any>()]); return json({errors:errors.results||[],attempts:attempts.results||[]}); }
  if(url.pathname==="/admin/automation/gemini-test"&&req.method==="POST") {
    try { return json(await testGemini(env)); } catch(e) { return json({ok:false,error:e instanceof Error?e.message:"GEMINI_TEST_FAILED"},502); }
  }
  if(url.pathname==="/admin/automation/browser-test"&&req.method==="POST") {
    try { return json(await testBrowser(env)); } catch(e) { return json({ok:false,error:e instanceof Error?e.message:"BROWSER_TEST_FAILED"},502); }
  }
  if(url.pathname==="/admin/password"&&req.method==="POST") {
    const body=await readJson(req,4096);
    if(typeof body.currentPassword!=="string"||typeof body.newPassword!=="string") return json({error:"PASSWORD_FIELDS_REQUIRED"},400);
    if(body.newPassword.length<12||body.newPassword.length>256) return json({error:"NEW_PASSWORD_MUST_BE_12_TO_256_CHARACTERS"},400);
    const stored=await env.DB.prepare("SELECT password_hash,salt,iterations FROM admin_credentials WHERE id=1").first<any>();
    if(!stored||!await verifyAdminPassword(body.currentPassword,stored)) return json({error:"CURRENT_PASSWORD_INCORRECT"},401);
    const hashed=await hashAdminPassword(body.newPassword);
    const current=await env.DB.prepare("SELECT updated_at FROM admin_credentials WHERE id=1").first<any>();
    const previous=Date.parse(current?.updated_at||"");
    const updatedAt=new Date(Math.max(Date.now(),Number.isFinite(previous)?previous+1:0)).toISOString();
    await env.DB.prepare("UPDATE admin_credentials SET password_hash=?,salt=?,iterations=?,updated_at=? WHERE id=1")
      .bind(hashed.passwordHash,hashed.salt,hashed.iterations,updatedAt).run();
    return json({ok:true,message:"ADMIN_PASSWORD_UPDATED"});
  }
  if(url.pathname==="/admin/storage/upload"&&req.method==="POST") {
    const form=await req.formData();
    const file=form.get("file");
    if(!(file instanceof File))return json({error:"UPLOAD_FILE_REQUIRED"},400);
    try{return json(await uploadAdminFile(env,file),201)}
    catch(e){return json({error:e instanceof Error?e.message:"STORAGE_UPLOAD_FAILED"},400)}
  }
  if(url.pathname==="/admin/storage/summary"&&req.method==="GET") {
    try {
      const [storage,dbCounts,dbSize]=await Promise.all([
        getStorageSummary(env),
        env.DB.prepare("SELECT (SELECT COUNT(*) FROM jobs) AS jobs,(SELECT COUNT(*) FROM provider_attempts) AS provider_attempts,(SELECT COUNT(*) FROM download_records) AS downloads,(SELECT COUNT(*) FROM job_errors) AS errors,(SELECT COUNT(*) FROM provider_integrations) AS provider_configs").first<any>(),
        env.DB.prepare("SELECT page_count AS pages,page_size AS page_size,(page_count*page_size) AS allocated_bytes,freelist_count AS free_pages,(freelist_count*page_size) AS free_page_bytes FROM pragma_page_count(),pragma_page_size(),pragma_freelist_count()").first<any>().catch(()=>null)
      ]);
      return json({ok:true,storage,database:{counts:dbCounts||{},pages:dbSize?.pages??null,pageSize:dbSize?.page_size??null,allocatedBytes:dbSize?.allocated_bytes??null,freePageBytes:dbSize?.free_page_bytes??null,measurement:dbSize?"SQLite page allocation":"D1 page statistics unavailable through this query"}});
    } catch(e) { return json({ok:false,error:e instanceof Error?e.message:"STORAGE_SUMMARY_FAILED"},502); }
  }
  if(url.pathname==="/admin/storage/objects"&&req.method==="GET") {
    const objects=await listTemporaryObjects(env,50);
    return json({objects});
  }
  if(url.pathname==="/admin/storage/download"&&req.method==="POST") {
    const body=await readJson(req,2048);
    if(typeof body.key!=="string") return json({error:"STORAGE_KEY_REQUIRED"},400);
    try { return json({downloadUrl:await createAdminDownloadUrl(env,body.key),expiresIn:300}); }
    catch(e) { return json({error:e instanceof Error?e.message:"STORAGE_DOWNLOAD_FAILED"},400); }
  }
  if(url.pathname==="/admin/storage/delete"&&req.method==="POST") {
    const body=await readJson(req,2048);
    if(typeof body.key!=="string"||!body.key.startsWith("temporary/")||body.key.includes("..")||body.key.length>512) return json({error:"INVALID_STORAGE_KEY"},400);
    try {
      await deleteStoredObject(env,body.key);
      await env.DB.prepare("UPDATE jobs SET result_object_key=NULL,result_url=NULL WHERE result_object_key=?").bind(body.key).run();
      return json({ok:true});
    } catch(e) { return json({error:e instanceof Error?e.message:"STORAGE_DELETE_FAILED"},502); }
  }
  if(url.pathname==="/admin/storage"&&req.method==="GET") {
    try { const status=await checkStorage(env); return json({ok:true,...status}); }
    catch(e) { return json({ok:false,error:e instanceof Error?e.message:"STORAGE_CHECK_FAILED"},503); }
  }
  if(url.pathname==="/admin/engine/provider-test"&&req.method==="POST") {
    const key=String(env.FASTSAVER_API_KEY||"");
    if(!key)return json({ok:false,status:"not_configured",message:"FastSaverAPI key is not configured."},503);
    try {
      const response=await fetch("https://api.fastsaver.io/v1/balance",{headers:{"X-Api-Key":key,"Accept":"application/json"},signal:AbortSignal.timeout(12000)});
      const data:any=await response.json().catch(()=>({}));
      if(!response.ok||data?.ok!==true)return json({ok:false,status:response.status===401?"invalid_key":response.status===429?"rate_limited":"unavailable",message:response.status===401?"FastSaverAPI rejected the configured key.":response.status===429?"FastSaverAPI rate limit reached.":"FastSaverAPI connection could not be verified."},502);
      return json({ok:true,status:"live",provider:"FastSaverAPI",credits:Number.isFinite(Number(data.credits))?Number(data.credits):null,plan:typeof data.plan==="string"?data.plan:null,rpmLimit:Number.isFinite(Number(data.rpm_limit))?Number(data.rpm_limit):null,checkedAt:now()});
    } catch {
      return json({ok:false,status:"unavailable",message:"FastSaverAPI could not be reached. Try again shortly."},502);
    }
  }
  if(url.pathname==="/admin/engine/overview"&&req.method==="GET") {
    const since=new Date(Date.now()-24*60*60*1000).toISOString();
    const rows=await env.DB.prepare("SELECT status,COUNT(*) AS count FROM jobs WHERE created_at>=? GROUP BY status").bind(since).all<any>();
    const totals:Record<string,number>={processing:0,awaiting_selection:0,ready:0,unsupported:0,failed:0};
    for(const row of rows.results||[])totals[row.status]=Number(row.count)||0;
    return json({window:"24h",since,until:now(),total:Object.values(totals).reduce((a,b)=>a+b,0),totals,provider:{name:"FastSaverAPI",configured:!!env.FASTSAVER_API_KEY,mode:isTestMode(env)?"test":"live"}});
  }
  if(url.pathname==="/admin/engine/history"&&req.method==="GET") {
    const limit=Math.min(100,Math.max(1,Number(url.searchParams.get("limit")||50)));
    const offset=Math.max(0,Number(url.searchParams.get("offset")||0));
    const count=await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM jobs)+(SELECT COUNT(*) FROM provider_attempts)+(SELECT COUNT(*) FROM download_records)+(SELECT COUNT(*) FROM job_errors) AS total`).first<any>();
    const rows=await env.DB.prepare(`SELECT * FROM (
      SELECT id AS event_id,id AS job_id,'job' AS event_type,source AS detail,status,created_at AS event_at,error_code FROM jobs
      UNION ALL
      SELECT id AS event_id,job_id,'provider_attempt' AS event_type,provider AS detail,outcome AS status,started_at AS event_at,error_code FROM provider_attempts
      UNION ALL
      SELECT id AS event_id,job_id,'download' AS event_type,provider||' · '||option_id AS detail,status,created_at AS event_at,NULL AS error_code FROM download_records
      UNION ALL
      SELECT id AS event_id,job_id,'job_error' AS event_type,source AS detail,'failed' AS status,created_at AS event_at,error_code FROM job_errors
    ) ORDER BY event_at DESC,event_id DESC LIMIT ? OFFSET ?`).bind(limit,offset).all<any>();
    return json({total:Number(count?.total||0),limit,offset,hasMore:offset+(rows.results||[]).length<Number(count?.total||0),history:rows.results||[]});
  }
  if(url.pathname==="/admin/overview"&&req.method==="GET") {
    const [counts,recent]=await Promise.all([
      env.DB.prepare("SELECT status,COUNT(*) AS count FROM jobs GROUP BY status").all<any>(),
      env.DB.prepare("SELECT id,source,status,created_at,updated_at,expires_at,error_code FROM jobs ORDER BY created_at DESC LIMIT 50").all<any>()
    ]);
    const totals:Record<string,number>={processing:0,awaiting_selection:0,ready:0,unsupported:0,failed:0};
    for(const row of counts.results||[]) totals[row.status]=Number(row.count)||0;
    return json({totals,total:Object.values(totals).reduce((a,b)=>a+b,0),recent:recent.results||[]});
  }
  if(url.pathname==="/admin/config"&&req.method==="GET") {
    const [rows,usage]=await Promise.all([env.DB.prepare("SELECT p.id,p.name,p.source,p.priority,p.enabled,p.secret_env_name,(SELECT MAX(pa.started_at) FROM provider_attempts pa WHERE lower(pa.provider)=lower(p.name) OR lower(pa.provider)=lower(p.source)) AS last_used_at,(SELECT COUNT(*) FROM provider_attempts pa WHERE lower(pa.provider)=lower(p.name) OR lower(pa.provider)=lower(p.source)) AS usage_count FROM provider_integrations p ORDER BY p.source,p.priority").all<any>(),env.DB.prepare("SELECT provider,MAX(started_at) AS last_used_at,COUNT(*) AS usage_count,SUM(CASE WHEN outcome='success' THEN 1 ELSE 0 END) AS successes,SUM(CASE WHEN outcome='failure' THEN 1 ELSE 0 END) AS failures FROM provider_attempts GROUP BY provider").all<any>()]);
    const integrations=rows.results||[];
    return json({
      testMode:isTestMode(env),
      gemini:{configured:!!env.GEMINI_API_KEY,model:env.GEMINI_MODEL||"gemini-3.5-flash-lite"},
      providerUsage:(usage.results||[]).map(p=>({provider:p.provider,lastUsedAt:p.last_used_at,usageCount:Number(p.usage_count||0),successes:Number(p.successes||0),failures:Number(p.failures||0)})),
      providers:{
        tiktok:{displayName:"TikTok",enabled:!!env.FASTSAVER_API_KEY,provider:"FastSaverAPI"},
        youtube:{displayName:"YouTube",enabled:!!env.FASTSAVER_API_KEY,provider:"FastSaverAPI"}
      },
      fastSaver:{sourceScope:await getFastSaverSourceScope(env)},
      integrations:integrations.map(p=>({id:p.id,name:p.name,source:p.source,priority:p.priority,enabled:!!p.enabled,secretConfigured:!!(p.secret_env_name&&env[p.secret_env_name]),lastUsedAt:p.last_used_at||null,usageCount:Number(p.usage_count||0)})),
      storage:{r2Configured:!!(env.R2_ACCOUNT_ID&&env.R2_ACCESS_KEY_ID&&env.R2_SECRET_ACCESS_KEY),provider:"Cloudflare R2",bucket:"veloza-media"}
    });
  }
  if(url.pathname==="/admin/providers"||url.pathname.startsWith("/admin/providers/")) return json({error:"LEGACY_PROVIDER_URL_CONFIGURATION_REMOVED"},410);
  return json({error:"NOT_FOUND"},404);
}
async function publicRoutes(req:Request,env:Env,url:URL) {
  if(url.pathname==="/health") return json({ok:true,service:"veloza-backend",mode:isTestMode(env)?"test":"live",time:now()});
  // Mobile clients do not ship a shared API secret; public job creation is throttled per IP.
  if(url.pathname==="/v1/providers"&&req.method==="GET") {
    const configured=!!env.FASTSAVER_API_KEY&&!isTestMode(env),scope=await getFastSaverSourceScope(env);
    const providers=[
      {source:"youtube",name:"YouTube",urlHosts:"youtube.com,youtu.be,m.youtube.com",enabled:configured&&(scope==="mixed"||scope==="youtube")},
      {source:"tiktok",name:"TikTok",urlHosts:"tiktok.com,vm.tiktok.com,vt.tiktok.com,m.tiktok.com",enabled:configured&&(scope==="mixed"||scope==="tiktok")}
    ];
    return json({mode:isTestMode(env)?"test":"live",providers});
  }
  if(url.pathname==="/v1/jobs"&&req.method==="POST") {
    const limited=await enforcePublicJobRateLimit(req,env);
    if(limited)return limited;
    const body=await readJson(req),source=String(body.source||""),input=String(body.url||"");
    if(!sourceOk(source)) return json({error:"UNSUPPORTED_SOURCE"},400);
    const provider=await env.DB.prepare("SELECT source FROM providers WHERE source=?").bind(source).first<any>();
    if(!provider) return json({error:"UNSUPPORTED_SOURCE"},400);
    if(!validSourceUrl(input,source)) return json({error:"INVALID_URL_OR_SOURCE_MISMATCH"},400);
    const jobId=makeId(),created=now(),expires=new Date(Date.now()+30*60*1000).toISOString();
    try {
      const resolved=await resolveJob(env,source,input,jobId);
      if(!resolved) {
        await env.DB.prepare("INSERT INTO jobs(id,source,input_url,status,created_at,updated_at,expires_at,error_code) VALUES(?,?,?,?,?,?,?,?)")
          .bind(jobId,source,input,"unsupported",created,created,expires,"PROVIDER_NOT_CONFIGURED").run();
        return json({jobId,status:"unsupported",errorCode:"PROVIDER_NOT_CONFIGURED"},202);
      }
      await env.DB.prepare("INSERT INTO jobs(id,source,input_url,status,provider_job_id,options_json,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(jobId,source,input,"awaiting_selection",resolved.providerJobId,JSON.stringify(resolved.options),created,created,expires).run();
      return json({jobId,status:"awaiting_selection",options:resolved.options,testMode:resolved.testMode},201);
    } catch(e) {
      const errorCode=e instanceof Error?e.message:"PROVIDER_ERROR";
      await env.DB.prepare("INSERT INTO jobs(id,source,input_url,status,created_at,updated_at,expires_at,error_code) VALUES(?,?,?,?,?,?,?,?)")
        .bind(jobId,source,input,"failed",created,now(),expires,errorCode).run();
      try { await env.DB.prepare("INSERT INTO job_errors(id,job_id,source,error_code,created_at) VALUES(?,?,?,?,?)")
        .bind(makeId(),jobId,source,errorCode,now()).run(); } catch { /* migration may still be rolling out */ }
      return json({jobId,status:"failed",errorCode,error:errorCode},502);
    }
  }
  const parts=url.pathname.split("/");
  if(parts.length===5&&parts[1]==="v1"&&parts[2]==="jobs"&&parts[4]==="cancel"&&req.method==="POST") {
    const row=await env.DB.prepare("SELECT id,status,expires_at FROM jobs WHERE id=?").bind(parts[3]).first<any>();
    if(!row) return json({error:"JOB_NOT_FOUND"},404);
    if(Date.parse(row.expires_at)<=Date.now()) return json({error:"JOB_EXPIRED",status:row.status},410);
    if(!["processing","awaiting_selection"].includes(row.status)) return json({error:"JOB_NOT_CANCELLABLE",status:row.status},409);
    await env.DB.prepare("UPDATE jobs SET status='failed',error_code='JOB_CANCELLED',updated_at=? WHERE id=?").bind(now(),row.id).run();
    return json({jobId:row.id,status:"cancelled"});
  }
  if(parts.length===5&&parts[1]==="v1"&&parts[2]==="jobs"&&parts[4]==="select"&&req.method==="POST") {
    const row=await env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(parts[3]).first<any>();
    if(!row) return json({error:"JOB_NOT_FOUND"},404);
    if(Date.parse(row.expires_at)<=Date.now()) {
      await env.DB.prepare("UPDATE jobs SET status='failed',error_code='JOB_EXPIRED',updated_at=? WHERE id=?").bind(now(),row.id).run();
      return json({error:"JOB_EXPIRED",status:"failed"},410);
    }
    if(row.status!=="awaiting_selection") return json({error:"JOB_NOT_SELECTABLE"},409);
    const body=await readJson(req,4096),options=JSON.parse(row.options_json||"[]");
    if(typeof body.optionId!=="string"||!options.some((o:any)=>o.id===body.optionId)) return json({error:"INVALID_OPTION"},400);
    try {
      const result=await selectOption(env,row.source as Source,row,body.optionId);
      await env.DB.prepare("UPDATE jobs SET status='ready',selected_option_id=?,result_url=?,updated_at=? WHERE id=?")
        .bind(body.optionId,result.downloadUrl,now(),row.id).run();
      if(result.objectKey) await env.DB.prepare("UPDATE jobs SET result_object_key=? WHERE id=?").bind(result.objectKey,row.id).run();
      try { await env.DB.prepare("INSERT INTO download_records(id,job_id,provider,option_id,object_key,expires_at,created_at,status) VALUES(?,?,?,?,?,?,?,'ready')")
        .bind(makeId(),row.id,result.provider,body.optionId,result.objectKey||null,result.expiresAt,now()).run(); } catch { /* migration may still be rolling out */ }
      return json({jobId:row.id,status:"ready",downloadUrl:result.downloadUrl,expiresAt:result.expiresAt,testMode:result.testMode,stored:!!result.objectKey,provider:result.provider});
    } catch(e) {
      const errorCode=e instanceof Error?e.message:"SELECTION_FAILED";
      await env.DB.prepare("UPDATE jobs SET status='failed',error_code=?,updated_at=? WHERE id=?").bind(errorCode,now(),row.id).run();
      try { await env.DB.prepare("INSERT INTO job_errors(id,job_id,source,error_code,created_at) VALUES(?,?,?,?,?)").bind(makeId(),row.id,row.source,errorCode,now()).run(); } catch { /* migration may still be rolling out */ }
      return json({error:errorCode,errorCode,status:"failed"},502);
    }
  }
  if(parts.length===4&&parts[1]==="v1"&&parts[2]==="jobs"&&req.method==="GET") {
    const row=await env.DB.prepare("SELECT id,source,status,options_json,error_code,expires_at,selected_option_id FROM jobs WHERE id=?").bind(parts[3]).first<any>();
    if(!row) return json({error:"JOB_NOT_FOUND"},404);
    if(Date.parse(row.expires_at)<=Date.now() && row.status!=="failed") {
      await env.DB.prepare("UPDATE jobs SET status='failed',error_code='JOB_EXPIRED',updated_at=? WHERE id=?").bind(now(),row.id).run();
      row.status="failed";row.error_code="JOB_EXPIRED";
    }
    const publicStatus=row.error_code==="JOB_CANCELLED"?"cancelled":row.status;
    return json({jobId:row.id,source:row.source,status:publicStatus,options:row.options_json?JSON.parse(row.options_json):[],selectedOptionId:row.selected_option_id,errorCode:row.error_code,expiresAt:row.expires_at});
  }
  return json({error:"NOT_FOUND"},404);
}
export default { async scheduled(_event:ScheduledEvent,env:Env,ctx:ExecutionContext) {
  // Keep the Render yt-dlp-host Free web service warm. Render spins down
  // after 15 minutes without inbound traffic; this runs every 10 minutes.
  ctx.waitUntil((async()=>{
    const base=String(env.YT_DLP_BASE_URL||"").replace(/\/$/,"");
    if(!base) return;
    try {
      const response=await fetch(new URL("/health",base),{method:"GET",signal:AbortSignal.timeout(10000)});
      if(!response.ok) console.error("YT_DLP_KEEPALIVE_FAILED",response.status);
    } catch(error) {
      console.error("YT_DLP_KEEPALIVE_ERROR",error instanceof Error?error.message:"KEEPALIVE_FAILED");
    }
  })());
  ctx.waitUntil((async()=>{
    const runId=makeId(),started=now();
    let removed=0,cleanupFailures=0;
    try {
      const expired=await env.DB.prepare("SELECT id,result_object_key FROM jobs WHERE expires_at<=? AND result_object_key IS NOT NULL LIMIT 100").bind(now()).all<any>();
      for(const row of expired.results||[]) {
        try {
          await deleteStoredObject(env,row.result_object_key);
          await env.DB.prepare("UPDATE jobs SET result_object_key=NULL,result_url=NULL WHERE id=?").bind(row.id).run();
          await env.DB.prepare("UPDATE download_records SET status='deleted' WHERE job_id=? AND object_key=?").bind(row.id,row.result_object_key).run();
          removed++;
        } catch { cleanupFailures++; }
      }
      try {
        await env.DB.prepare("UPDATE download_records SET status='expired' WHERE status='ready' AND expires_at<=?").bind(now()).run();
      } catch { cleanupFailures++; }
      await env.DB.prepare("INSERT INTO automation_runs(id,task_name,status,started_at,finished_at,details_json,error_code) VALUES(?,?,?,?,?,?,?)")
        .bind(runId,"temporary-media-cleanup",cleanupFailures?"partial":"success",started,now(),JSON.stringify({expiredFilesRemoved:removed,cleanupFailures}),cleanupFailures?"CLEANUP_PARTIAL":null).run();
    } catch(error) {
      try { await env.DB.prepare("INSERT INTO automation_runs(id,task_name,status,started_at,finished_at,details_json,error_code) VALUES(?,?,?,?,?,?,?)")
        .bind(runId,"temporary-media-cleanup","failed",started,now(),JSON.stringify({expiredFilesRemoved:removed,cleanupFailures}),error instanceof Error?error.message:"AUTOMATION_FAILED").run(); } catch {}
    }
  })());
}, async fetch(req:Request,env:Env):Promise<Response> {
  const url=new URL(req.url);
  try {
    if(req.method==="OPTIONS") return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,PUT,DELETE,OPTIONS","access-control-allow-headers":"content-type,authorization,x-veloza-api-key"}});
    const isAdminApi=url.pathname==="/admin/provider-manager"||url.pathname==="/admin/login"||url.pathname==="/admin/password"||url.pathname==="/admin/config"||url.pathname==="/admin/session"||url.pathname==="/admin/logout"||url.pathname==="/admin/overview"||url.pathname.startsWith("/admin/engine/")||url.pathname==="/admin/providers"||url.pathname.startsWith("/admin/provider-keys")||url.pathname.startsWith("/admin/storage")||url.pathname.startsWith("/admin/providers/")||url.pathname.startsWith("/admin/automation");
    let res:Response;
    if(isAdminApi) res=await adminRoutes(req,env,url);
    else if((url.pathname==="/"||url.pathname==="/admin"||url.pathname==="/admin/")&&req.method==="GET") {
      const assetUrl=new URL("/",req.url);
      res=await env.ASSETS.fetch(new Request(assetUrl,req));
    } else res=await publicRoutes(req,env,url);
    const headers=new Headers(res.headers);
    headers.set("access-control-allow-origin","*");headers.set("access-control-allow-methods","GET,POST,PUT,DELETE,OPTIONS");headers.set("access-control-allow-headers","content-type,authorization,x-veloza-api-key");
    headers.set("x-content-type-options","nosniff");headers.set("referrer-policy","no-referrer");headers.set("x-frame-options","DENY");
    if(url.pathname==="/"||url.pathname==="/admin"||url.pathname==="/admin/"||url.pathname==="/admin/provider-manager"){
      headers.set("cache-control","no-store");
      headers.set("content-security-policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    }
    return new Response(res.body,{status:res.status,headers});
  } catch(e) {
    const message=e instanceof Error?e.message:"INTERNAL_ERROR";
    if(message==="INVALID_JSON")return json({error:message},400);
    if(message==="BODY_TOO_LARGE")return json({error:message},413);
    return json({error:message},500);
  }
}};
