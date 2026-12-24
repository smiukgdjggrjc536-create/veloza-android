import type { Env } from "./types";
import { json, makeId, now } from "./security";

type SavedProvider={id:string;name:string;created_at:string;updated_at:string};
async function keyFor(env:Env){
 const secret=String(env.TOKEN_SECRET||"");
 if(secret.length<32)throw new Error("TOKEN_SECRET_MUST_BE_AT_LEAST_32_CHARACTERS");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("VELOZA_PROVIDER_VAULT:"+secret));
 return crypto.subtle.importKey("raw",digest,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptApiKey(env:Env,value:string){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},await keyFor(env),new TextEncoder().encode(value));
 const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v));
 return b64(iv)+"."+b64(new Uint8Array(cipher));
}
const validate=(body:any)=>{
 const name=String(body.name||"").trim(),apiKey=String(body.apiKey||"").trim();
 if(name.length<2||name.length>80)throw new Error("INVALID_PROVIDER_NAME");
 if(apiKey.length>4096)throw new Error("API_KEY_TOO_LONG");
 return{name,apiKey};
};
export async function providerAdminRoutes(req:Request,env:Env,url:URL):Promise<Response|null>{
 if(url.pathname!=="/admin/providers"&&!url.pathname.match(/^\/admin\/providers\/[a-zA-Z0-9_-]+$/))return null;
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS provider_credentials (id TEXT PRIMARY KEY,name TEXT NOT NULL,api_key_ciphertext TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)").run();
 if(url.pathname==="/admin/providers"&&req.method==="GET"){
  const rows=await env.DB.prepare("SELECT id,name,created_at,updated_at FROM provider_credentials ORDER BY created_at DESC").all<SavedProvider>();
  return json({providers:rows.results||[]});
 }
 if(url.pathname==="/admin/providers"&&req.method==="POST"){
  try{
   const c=validate(await req.json());
   if(c.apiKey.length<4)throw new Error("API_KEY_REQUIRED");
   const id=makeId(),stamp=now(),encrypted=await encryptApiKey(env,c.apiKey);
   await env.DB.prepare("INSERT INTO provider_credentials(id,name,api_key_ciphertext,created_at,updated_at) VALUES(?,?,?,?,?)").bind(id,c.name,encrypted,stamp,stamp).run();
   return json({ok:true,id,name:c.name},201);
  }catch(e){return json({error:e instanceof Error?e.message:"PROVIDER_SAVE_FAILED"},400)}
 }
 const match=url.pathname.match(/^\/admin\/providers\/([a-zA-Z0-9_-]+)$/);
 if(!match)return null;
 const id=match[1];
 if(req.method==="PUT"){
  try{
   const body=await req.json() as any,name=String(body.name||"").trim(),apiKey=String(body.apiKey||"").trim();
   if(name.length<2||name.length>80)throw new Error("INVALID_PROVIDER_NAME");
   if(apiKey.length>4096)throw new Error("API_KEY_TOO_LONG");
   const current=await env.DB.prepare("SELECT id FROM provider_credentials WHERE id=?").bind(id).first<any>();
   if(!current)return json({error:"PROVIDER_NOT_FOUND"},404);
   if(apiKey){const encrypted=await encryptApiKey(env,apiKey);await env.DB.prepare("UPDATE provider_credentials SET name=?,api_key_ciphertext=?,updated_at=? WHERE id=?").bind(name,encrypted,now(),id).run()}
   else await env.DB.prepare("UPDATE provider_credentials SET name=?,updated_at=? WHERE id=?").bind(name,now(),id).run();
   return json({ok:true});
  }catch(e){return json({error:e instanceof Error?e.message:"PROVIDER_UPDATE_FAILED"},400)}
 }
 if(req.method==="DELETE"){
  await env.DB.prepare("DELETE FROM provider_credentials WHERE id=?").bind(id).run();
  return json({ok:true});
 }
 return json({error:"METHOD_NOT_ALLOWED"},405);
}
