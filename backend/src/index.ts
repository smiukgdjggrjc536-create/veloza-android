export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_PASSWORD: string;
  TOKEN_SECRET: string;
  PROVIDER_HOST_ALLOWLIST: string;
}
type Source = "tiktok" | "youtube";
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const sourceOk = (s: string): s is Source => s === "tiktok" || s === "youtube";
async function hmac(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function makeToken(env: Env) {
  const exp = Math.floor(Date.now()/1000)+60*60*8, nonce=id();
  return exp+"."+nonce+"."+await hmac(env.TOKEN_SECRET,exp+"."+nonce);
}
async function validToken(env: Env, req: Request) {
  const raw=req.headers.get("authorization")||"", token=raw.startsWith("Bearer ")?raw.slice(7):"";
  const [exp,nonce,sig]=token.split(".");
  if(!exp||!nonce||!sig||Number(exp)<Math.floor(Date.now()/1000)) return false;
  return (await hmac(env.TOKEN_SECRET,exp+"."+nonce))===sig;
}
function allowedEndpoint(raw: string, env: Env) {
  const u=new URL(raw);
  const hosts=(env.PROVIDER_HOST_ALLOWLIST||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(u.protocol!=="https:" || !hosts.includes(u.hostname.toLowerCase())) throw new Error("PROVIDER_HOST_NOT_ALLOWED");
  if(u.username||u.password) throw new Error("INVALID_PROVIDER_ENDPOINT");
  return u.toString();
}
async function provider(env: Env, source: Source) {
  return env.DB.prepare("SELECT source,display_name,endpoint,enabled,authorization_note FROM providers WHERE source=?").bind(source).first<any>();
}
async function adminRoutes(req: Request, env: Env, url: URL) {
  if(url.pathname==="/admin/login" && req.method==="POST"){
    const body=await req.json<any>();
    if(!env.ADMIN_PASSWORD || body.password!==env.ADMIN_PASSWORD) return json({error:"INVALID_CREDENTIALS"},401);
    return json({token:await makeToken(env)});
  }
  if(!await validToken(env,req)) return json({error:"UNAUTHORIZED"},401);
  if(url.pathname==="/admin/config" && req.method==="GET"){
    const rows=await env.DB.prepare("SELECT source,display_name,endpoint,enabled,authorization_note FROM providers").all<any>();
    const out:Record<string,unknown>={};
    for(const r of rows.results||[]) out[r.source]={displayName:r.display_name,endpoint:r.endpoint||"",enabled:!!r.enabled,authorizationNote:r.authorization_note||""};
    return json(out);
  }
  const match=url.pathname.match(/^\/admin\/providers\/(tiktok|youtube)$/);
  if(match && req.method==="PUT"){
    const source=match[1] as Source, body=await req.json<any>();
    let endpoint:string|null=null;
    try { endpoint=body.endpoint?allowedEndpoint(String(body.endpoint),env):null; }
    catch(e){ return json({error:String(e)},400); }
    const enabled=body.enabled===true;
    if(enabled && !endpoint) return json({error:"ENDPOINT_REQUIRED"},400);
    if(enabled && !String(body.authorizationNote||"").trim()) return json({error:"AUTHORIZATION_NOTE_REQUIRED"},400);
    await env.DB.prepare("UPDATE providers SET endpoint=?,enabled=?,authorization_note=?,updated_at=? WHERE source=?")
      .bind(endpoint,enabled?1:0,String(body.authorizationNote||""),now(),source).run();
    return json({ok:true,source,enabled});
  }
  return json({error:"NOT_FOUND"},404);
}
async function publicRoutes(req: Request, env: Env, url: URL) {
  if(url.pathname==="/health") return json({ok:true,service:"veloza-backend",time:now()});
  if(url.pathname==="/v1/providers" && req.method==="GET"){
    const rows=await env.DB.prepare("SELECT source,display_name,enabled FROM providers").all<any>();
    return json({providers:(rows.results||[]).map(r=>({source:r.source,name:r.display_name,enabled:!!r.enabled}))});
  }
  if(url.pathname==="/v1/jobs" && req.method==="POST"){
    const body=await req.json<any>(), source=String(body.source||""), input=String(body.url||"");
    if(!sourceOk(source)) return json({error:"UNSUPPORTED_SOURCE"},400);
    let parsed:URL; try{parsed=new URL(input)}catch{return json({error:"INVALID_URL"},400)}
    const host=parsed.hostname.toLowerCase();
    const valid=source==="tiktok" ? (host==="tiktok.com"||host.endsWith(".tiktok.com")) : (host==="youtube.com"||host.endsWith(".youtube.com")||host==="youtu.be");
    if(parsed.protocol!=="https:"||!valid) return json({error:"URL_SOURCE_MISMATCH"},400);
    const p=await provider(env,source);
    const jobId=id(), timestamp=now(), expiry=new Date(Date.now()+30*60*1000).toISOString();
    if(!p?.enabled||!p.endpoint){
      await env.DB.prepare("INSERT INTO jobs(id,source,input_url,status,created_at,updated_at,expires_at,error_code) VALUES(?,?,?,?,?,?,?,?)")
       .bind(jobId,source,input,"unsupported",timestamp,timestamp,expiry,"AUTHORIZED_PROVIDER_NOT_CONFIGURED").run();
      return json({jobId,status:"unsupported",message:"No authorized provider is enabled for this source."},202);
    }
    let endpoint:string; try{endpoint=allowedEndpoint(p.endpoint,env)}catch{return json({error:"PROVIDER_CONFIGURATION_INVALID"},503)}
    const r=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({url:input,jobId})});
    if(!r.ok) return json({error:"PROVIDER_UNAVAILABLE"},502);
    const data=await r.json<any>();
    if(data.status!=="ready"||!Array.isArray(data.options)) return json({error:"INVALID_PROVIDER_RESPONSE"},502);
    const options=data.options.filter((o:any)=>typeof o.id==="string"&&typeof o.label==="string").map((o:any)=>({id:o.id,label:o.label,mimeType:o.mimeType||"application/octet-stream",estimatedBytes:Number.isFinite(o.estimatedBytes)?o.estimatedBytes:null}));
    await env.DB.prepare("INSERT INTO jobs(id,source,input_url,status,provider_job_id,options_json,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(jobId,source,input,"awaiting_selection",data.providerJobId||null,JSON.stringify(options),timestamp,timestamp,expiry).run();
    return json({jobId,status:"awaiting_selection",options},201);
  }
  const jm=url.pathname.match(/^\/v1\/jobs\/([\w-]+)$/);
  if(jm&&req.method==="GET"){
    const row=await env.DB.prepare("SELECT id,source,status,options_json,error_code,expires_at FROM jobs WHERE id=?").bind(jm[1]).first<any>();
    if(!row) return json({error:"JOB_NOT_FOUND"},404);
    return json({jobId:row.id,source:row.source,status:row.status,options:row.options_json?JSON.parse(row.options_json):[],errorCode:row.error_code,expiresAt:row.expires_at});
  }
  const sm=url.pathname.match(/^\/v1\/jobs\/([\w-]+)\/select$/);
  if(sm&&req.method==="POST"){
    const row=await env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(sm[1]).first<any>();
    if(!row) return json({error:"JOB_NOT_FOUND"},404);
    const body=await req.json<any>(), options=JSON.parse(row.options_json||"[]");
    if(!options.some((o:any)=>o.id===body.optionId)) return json({error:"INVALID_OPTION"},400);
    const p=await provider(env,row.source as Source);
    if(!p?.enabled||!p.endpoint||!row.provider_job_id) return json({error:"PROVIDER_NOT_READY"},409);
    const endpoint=allowedEndpoint(p.endpoint,env).replace(/\/$/,"")+"/select";
    const r=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({providerJobId:row.provider_job_id,optionId:body.optionId,jobId:row.id})});
    if(!r.ok) return json({error:"PROVIDER_SELECTION_FAILED"},502);
    const result=await r.json<any>();
    if(typeof result.downloadUrl!=="string"||!result.downloadUrl.startsWith("https://")) return json({error:"INVALID_DELIVERY_URL"},502);
    await env.DB.prepare("UPDATE jobs SET status='ready',selected_option_id=?,result_url=?,updated_at=? WHERE id=?")
      .bind(body.optionId,result.downloadUrl,now(),row.id).run();
    return json({jobId:row.id,status:"ready",downloadUrl:result.downloadUrl,expiresAt:result.expiresAt||row.expires_at});
  }
  return json({error:"NOT_FOUND"},404);
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url=new URL(req.url);
    try {
      if(url.pathname.startsWith("/admin/")) return await adminRoutes(req,env,url);
      if(req.method==="OPTIONS") return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,PUT,OPTIONS","access-control-allow-headers":"content-type,authorization"}});
      const res=await publicRoutes(req,env,url);
      const h=new Headers(res.headers);h.set("access-control-allow-origin","*");h.set("access-control-allow-methods","GET,POST,OPTIONS");h.set("access-control-allow-headers","content-type,authorization");
      return new Response(res.body,{status:res.status,headers:h});
    } catch(e) { return json({error:"INTERNAL_ERROR",detail:env.ENVIRONMENT==="prototype"?String(e):undefined},500); }
  }
};
