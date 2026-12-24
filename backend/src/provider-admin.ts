import type { Env } from "./types";
import { json, makeId, now } from "./security";
import { allowedEndpoint } from "./security";
import { testProvider } from "./providers";

const hostList=(value:unknown)=>{
 if(!Array.isArray(value)||value.length<1||value.length>30)throw new Error("HOST_LIST_REQUIRED");
 const hosts=value.map(v=>String(v).trim().toLowerCase());
 for(const h of hosts){
  if(!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(h)||/^[0-9.]+$/.test(h)||h.includes(":")||h==="localhost"||h.endsWith(".local")||h.endsWith(".internal"))throw new Error("INVALID_HOST");
 }
 return [...new Set(hosts)];
};
const clean=(body:any,env:Env)=>{
 const name=String(body.name||"").trim(),source=String(body.source||"tiktok").trim().toLowerCase();
 if(name.length<2||name.length>80)throw new Error("INVALID_PROVIDER_NAME");
 const endpoint=allowedEndpoint(String(body.endpoint||""),env);
 const method=String(body.method||"GET").toUpperCase();
 if(!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(source))throw new Error("INVALID_SOURCE");
 if(!["tiktok","youtube","mixed"].includes(source))throw new Error("UNSUPPORTED_PROVIDER_SOURCE");
 if(!["GET","POST"].includes(method))throw new Error("INVALID_HTTP_METHOD");
 const authHeaderName=String(body.authHeaderName||"").trim();
 const secretEnvName=String(body.secretEnvName||"").trim();
 if(authHeaderName&&(!/^[A-Za-z0-9-]{1,64}$/.test(authHeaderName)||/^(host|content-length|cookie|connection|transfer-encoding)$/i.test(authHeaderName)))throw new Error("INVALID_AUTH_HEADER");
 if(secretEnvName&&!/^VELOZA_PROVIDER_[A-Z0-9_]{2,48}$/.test(secretEnvName))throw new Error("INVALID_SECRET_REFERENCE");
 const request=body.request&&typeof body.request==="object"?body.request:{};
 const staticParams=request.staticParams&&typeof request.staticParams==="object"&&!Array.isArray(request.staticParams)?request.staticParams:{};
 if(JSON.stringify(staticParams).length>4096)throw new Error("REQUEST_PARAMS_TOO_LARGE");
 const mapping=body.mapping&&typeof body.mapping==="object"?body.mapping:{};
 const paths=["optionsPath","idPath","labelPath","mimeTypePath","downloadUrlPath"];
 for(const key of paths)if(typeof mapping[key]!=="string"||mapping[key].length>160)throw new Error("INVALID_RESPONSE_MAPPING");
 if(mapping.sizePath!=null&&(typeof mapping.sizePath!=="string"||mapping.sizePath.length>160))throw new Error("INVALID_SIZE_MAPPING");
 const urlHosts=hostList(body.urlHosts),downloadHosts=hostList(body.downloadHosts);
 const priority=Number(body.priority??100);
 if(!Number.isInteger(priority)||priority<1||priority>10000)throw new Error("INVALID_PRIORITY");
 return {name,source,endpoint,method,request:{urlLocation:request.urlLocation==="body"?"body":"query",urlParameter:/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(String(request.urlParameter||"url"))?String(request.urlParameter||"url"):"url",staticParams},authHeaderName:authHeaderName||null,secretEnvName:secretEnvName||null,mapping,urlHosts,downloadHosts,priority,enabled:body.enabled===true};
};
export async function providerAdminRoutes(req:Request,env:Env,url:URL):Promise<Response|null>{
 const vault=await providerKeyVault(req,env,url);if(vault)return vault;
 if(url.pathname==="/admin/providers"&&req.method==="GET"){
  const rows=await env.DB.prepare("SELECT * FROM provider_integrations ORDER BY source,priority,created_at").all<any>();
  return json({providers:(rows.results||[]).map(p=>({id:p.id,name:p.name,source:p.source,endpoint:p.endpoint,method:p.method,request:JSON.parse(p.request_json||"{}"),authHeaderName:p.auth_header_name,secretEnvName:p.secret_env_name,secretConfigured:!!(p.secret_env_name&&env[p.secret_env_name]),mapping:{optionsPath:p.options_path,idPath:p.id_path,labelPath:p.label_path,mimeTypePath:p.mime_type_path,sizePath:p.size_path,downloadUrlPath:p.download_url_path},urlHosts:JSON.parse(p.url_hosts_json||"[]"),downloadHosts:JSON.parse(p.download_hosts_json||"[]"),priority:p.priority,enabled:!!p.enabled}))});
 }
 const match=url.pathname.match(/^\/admin\/providers\/([a-zA-Z0-9_-]+)(?:\/(test|toggle))?$/);
 if(url.pathname==="/admin/providers"&&req.method==="POST"){
  try{const c=clean(await req.json(),env);const id=makeId();await env.DB.prepare("INSERT INTO provider_integrations(id,name,source,endpoint,method,request_json,auth_header_name,secret_env_name,options_path,id_path,label_path,mime_type_path,size_path,download_url_path,url_hosts_json,download_hosts_json,priority,enabled,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(id,c.name,c.source,c.endpoint,c.method,JSON.stringify(c.request),c.authHeaderName,c.secretEnvName,c.mapping.optionsPath,c.mapping.idPath,c.mapping.labelPath,c.mapping.mimeTypePath,c.mapping.sizePath||null,c.mapping.downloadUrlPath,JSON.stringify(c.urlHosts),JSON.stringify(c.downloadHosts),c.priority,c.enabled?1:0,now(),now()).run();return json({ok:true,id},201)}catch(e){return json({error:e instanceof Error?e.message:"PROVIDER_CREATE_FAILED"},400)}
 }
 if(!match)return null;
 const id=match[1],action=match[2];
 if(action==="test"&&req.method==="POST"){try{const body=await req.json() as any;return json(await testProvider(env,id,String(body.sampleUrl||"")))}catch(e){return json({ok:false,error:e instanceof Error?e.message:"PROVIDER_TEST_FAILED"},502)}}
 if(action==="toggle"&&req.method==="POST"){const body=await req.json() as any;await env.DB.prepare("UPDATE provider_integrations SET enabled=?,updated_at=? WHERE id=?").bind(body.enabled?1:0,now(),id).run();return json({ok:true})}
 if(req.method==="PUT"){
  try{const c=clean(await req.json(),env);const r=await env.DB.prepare("UPDATE provider_integrations SET name=?,source=?,endpoint=?,method=?,request_json=?,auth_header_name=?,secret_env_name=?,options_path=?,id_path=?,label_path=?,mime_type_path=?,size_path=?,download_url_path=?,url_hosts_json=?,download_hosts_json=?,priority=?,enabled=?,updated_at=? WHERE id=?")
   .bind(c.name,c.source,c.endpoint,c.method,JSON.stringify(c.request),c.authHeaderName,c.secretEnvName,c.mapping.optionsPath,c.mapping.idPath,c.mapping.labelPath,c.mapping.mimeTypePath,c.mapping.sizePath||null,c.mapping.downloadUrlPath,JSON.stringify(c.urlHosts),JSON.stringify(c.downloadHosts),c.priority,c.enabled?1:0,now(),id).run();return r.meta.changes?json({ok:true}):json({error:"PROVIDER_NOT_FOUND"},404)}catch(e){return json({error:e instanceof Error?e.message:"PROVIDER_UPDATE_FAILED"},400)}
 }
 if(req.method==="DELETE"){await env.DB.prepare("DELETE FROM provider_integrations WHERE id=?").bind(id).run();return json({ok:true})}
 return json({error:"METHOD_NOT_ALLOWED"},405);
}

async function vaultKey(env:Env){
 const secret=String(env.TOKEN_SECRET||"");if(secret.length<32)throw new Error("TOKEN_SECRET_MUST_BE_AT_LEAST_32_CHARACTERS");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("VELOZA_PROVIDER_VAULT:"+secret));
 return crypto.subtle.importKey("raw",digest,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptProviderKey(env:Env,value:string){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},await vaultKey(env),new TextEncoder().encode(value));
 const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v));
 return b64(iv)+"."+b64(new Uint8Array(encrypted));
}
async function providerKeyVault(req:Request,env:Env,url:URL):Promise<Response|null>{
 if(url.pathname!=="/admin/provider-keys"&&!url.pathname.startsWith("/admin/provider-keys/"))return null;
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS provider_credentials (id TEXT PRIMARY KEY,name TEXT NOT NULL,api_key_ciphertext TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)").run();
 if(url.pathname==="/admin/provider-keys"&&req.method==="GET"){
  const rows=await env.DB.prepare("SELECT id,name,created_at,updated_at FROM provider_credentials ORDER BY created_at DESC").all<any>();
  return json({providers:rows.results||[]});
 }
 if(url.pathname==="/admin/provider-keys"&&req.method==="POST"){
  try{const body=await req.json() as any,name=String(body.name||"").trim(),apiKey=String(body.apiKey||"").trim();if(name.length<2||name.length>80)throw new Error("INVALID_PROVIDER_NAME");if(apiKey.length<4||apiKey.length>4096)throw new Error("INVALID_API_KEY");const id=makeId(),stamp=now(),cipher=await encryptProviderKey(env,apiKey);await env.DB.prepare("INSERT INTO provider_credentials(id,name,api_key_ciphertext,created_at,updated_at) VALUES(?,?,?,?,?)").bind(id,name,cipher,stamp,stamp).run();return json({ok:true,id,name},201)}catch(e){return json({error:e instanceof Error?e.message:"PROVIDER_SAVE_FAILED"},400)}
 }
 const match=url.pathname.match(/^\/admin\/provider-keys\/([a-zA-Z0-9_-]+)$/);if(!match)return json({error:"NOT_FOUND"},404);
 const id=match[1];
 if(req.method==="PUT"){try{const body=await req.json() as any,name=String(body.name||"").trim(),apiKey=String(body.apiKey||"").trim();if(name.length<2||name.length>80)throw new Error("INVALID_PROVIDER_NAME");if(apiKey.length>4096)throw new Error("API_KEY_TOO_LONG");const exists=await env.DB.prepare("SELECT id FROM provider_credentials WHERE id=?").bind(id).first<any>();if(!exists)return json({error:"PROVIDER_NOT_FOUND"},404);if(apiKey){const cipher=await encryptProviderKey(env,apiKey);await env.DB.prepare("UPDATE provider_credentials SET name=?,api_key_ciphertext=?,updated_at=? WHERE id=?").bind(name,cipher,now(),id).run()}else await env.DB.prepare("UPDATE provider_credentials SET name=?,updated_at=? WHERE id=?").bind(name,now(),id).run();return json({ok:true})}catch(e){return json({error:e instanceof Error?e.message:"PROVIDER_UPDATE_FAILED"},400)}}
 if(req.method==="DELETE"){await env.DB.prepare("DELETE FROM provider_credentials WHERE id=?").bind(id).run();return json({ok:true})}
 return json({error:"METHOD_NOT_ALLOWED"},405);
}
