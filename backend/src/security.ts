import type { Env } from "./types";
export const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export const now=()=>new Date().toISOString();
export const makeId=()=>crypto.randomUUID();
export function isTestMode(env:Env){return env.TEST_MODE==="true";}
export async function hmac(secret:string,value:string){
 if(secret.length<32)throw new Error("TOKEN_SECRET_MUST_BE_AT_LEAST_32_CHARACTERS");
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value));
 return btoa(String.fromCharCode(...new Uint8Array(sig))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
export async function makeToken(env:Env,credentialUpdatedAt:string){
 if(typeof env.TOKEN_SECRET!=="string"||env.TOKEN_SECRET.length<32)throw new Error("TOKEN_SECRET_MUST_BE_AT_LEAST_32_CHARACTERS");
 const exp=Math.floor(Date.now()/1000)+14400,nonce=makeId(),version=String(Date.parse(credentialUpdatedAt));
 if(!Number.isSafeInteger(Number(version)))throw new Error("INVALID_ADMIN_CREDENTIAL_VERSION");
 const payload=exp+"."+nonce+"."+version;return payload+"."+await hmac(env.TOKEN_SECRET,payload);
}
export async function validToken(env:Env,req:Request){
 if(typeof env.TOKEN_SECRET!=="string"||env.TOKEN_SECRET.length<32)return false;
 const raw=req.headers.get("authorization")||"",bearer=raw.startsWith("Bearer ")?raw.slice(7):"",cookie=req.headers.get("cookie")||"",match=cookie.match(/(?:^|;\\s*)veloza_admin_session=([^;]+)/),token=bearer|| (match?decodeURIComponent(match[1]):"");
 const [exp,nonce,version,sig,...extra]=token.split(".");
 if(extra.length||!exp||!nonce||!version||!sig||!/^[A-Za-z0-9-]+$/.test(nonce)||!/^\d+$/.test(version)||!Number.isSafeInteger(Number(exp))||String(Number(exp))!==exp||Number(exp)<Math.floor(Date.now()/1000)||Number(exp)>Math.floor(Date.now()/1000)+14460)return false;
 const payload=exp+"."+nonce+"."+version,expected=await hmac(env.TOKEN_SECRET,payload);if(expected.length!==sig.length)return false;
 let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^sig.charCodeAt(i);if(diff!==0)return false;
 const credential=await env.DB.prepare("SELECT updated_at FROM admin_credentials WHERE id=1").first<any>();
 return !!credential&&String(Date.parse(credential.updated_at))===version;
}
// Cloudflare Workers Web Crypto supports PBKDF2 up to 100,000 iterations.
// Keep the stored value aligned with that runtime limit so bootstrap and verification work.
const PASSWORD_ITERATIONS=100000;
const toBase64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const fromBase64=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export async function hashAdminPassword(password:string){
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:PASSWORD_ITERATIONS,hash:"SHA-256"},key,256);
 return{passwordHash:toBase64(new Uint8Array(bits)),salt:toBase64(salt),iterations:PASSWORD_ITERATIONS};
}
export async function verifyAdminPassword(password:string,record:any){
 if(typeof record?.password_hash!=="string"||typeof record?.salt!=="string"||!Number.isSafeInteger(record?.iterations)||record.iterations<100000||record.iterations>1000000)return false;
 try{
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",salt:fromBase64(record.salt),iterations:record.iterations,hash:"SHA-256"},key,256));
  const expected=fromBase64(record.password_hash);if(bits.length!==expected.length)return false;
  let diff=0;for(let i=0;i<bits.length;i++)diff|=bits[i]^expected[i];return diff===0;
 }catch{return false;}
}
export function allowedEndpoint(raw:string,env:Env){
 const u=new URL(raw);
 const host=u.hostname.toLowerCase();
 const ipLiteral=/^[0-9]{1,3}([.][0-9]{1,3}){3}$/.test(host)||host.includes(":");
 const blockedHost=host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal")||host==="metadata.google.internal";
 const allowlist=(env.PROVIDER_HOST_ALLOWLIST||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(u.protocol!=="https:"||u.username||u.password||ipLiteral||blockedHost||!host.includes(".")||(allowlist.length>0&&!allowlist.includes(host)))throw new Error("INVALID_PROVIDER_ENDPOINT");
 return u.toString().endsWith("/")?u.toString().slice(0,-1):u.toString();
}
export function validDeliveryUrl(raw:string,env:Env){
 let u:URL;try{u=new URL(raw);}catch{return false;}
 if(u.protocol!=="https:"||u.username||u.password||u.href.length>4096)return false;
 const host=u.hostname.toLowerCase();
 const configured=(env.DELIVERY_HOST_ALLOWLIST||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
 const trustedRoots=["boxland.app","tiktokcdn.com","tiktokcdn-us.com","tiktokcdn-eu.com","tiktokcdn-in.com","byteoversea.com","ibytedtos.com","ipstatp.com"];
 return configured.includes(host)||trustedRoots.some(root=>host===root||host.endsWith("."+root));
}
export async function readJson(req:Request,maxBytes=16384):Promise<any>{
 const length=Number(req.headers.get("content-length")||0);if(length>maxBytes)throw new Error("BODY_TOO_LARGE");
 const raw=await req.text();if(new TextEncoder().encode(raw).length>maxBytes)throw new Error("BODY_TOO_LARGE");
 try{return JSON.parse(raw);}catch{throw new Error("INVALID_JSON");}
}
export function validSourceUrl(raw:string,source:string){
 let u:URL;try{u=new URL(raw);}catch{return false;}
 if(u.protocol!=="https:"||u.username||u.password||u.href.length>2048)return false;
 const h=u.hostname.toLowerCase().replace(/^www\\./,"");
 const tiktok=["tiktok.com","vm.tiktok.com","vt.tiktok.com"];
 const youtube=["youtube.com","youtu.be","m.youtube.com","music.youtube.com"];
 const allowed=source==="tiktok"?tiktok:source==="youtube"?youtube:[];
 return allowed.some(root=>h===root||h.endsWith("."+root));
}
