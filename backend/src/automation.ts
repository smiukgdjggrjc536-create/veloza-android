import type { Env } from "./types";

export async function testGemini(env:Env){
 if(!env.GEMINI_API_KEY)return {ok:false,configured:false,error:"GEMINI_API_KEY_NOT_CONFIGURED"};
 const model=(env.GEMINI_MODEL||"gemini-2.5-flash").trim();
 if(!/^[a-zA-Z0-9._-]{1,80}$/.test(model))throw new Error("INVALID_GEMINI_MODEL");
 const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:"Reply with exactly: VELOZA GEMINI CONNECTION OK"}]}],generationConfig:{temperature:0,maxOutputTokens:24}}),signal:AbortSignal.timeout(12000)});
 const data:any=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(typeof data?.error?.message==="string"?"GEMINI_API_ERROR: "+data.error.message:"GEMINI_API_ERROR");
 const reply=data?.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||"").join("").trim()||"";
 return {ok:true,configured:true,model,reply:reply.slice(0,120)};
}

export async function testBrowser(env:Env){
 if(!env.BROWSER) return {ok:false,configured:false,error:"BROWSER_BINDING_NOT_CONFIGURED"};
 // Keep the Cloudflare-only module out of Node/Vitest's static dependency graph.
 const packageName="@cloudflare/playwright";
 const playwright:any=await import(/* @vite-ignore */ packageName);
 const browser=await playwright.launch(env.BROWSER);
 try{
  const page=await browser.newPage();
  await page.goto("https://example.com",{waitUntil:"domcontentloaded",timeout:12000});
  return {ok:true,configured:true,title:(await page.title()).slice(0,120),engine:"Cloudflare Browser Run / Playwright"};
 }finally{await browser.close();}
}

export const adapterCatalog=[
 {id:"tiktok",name:"TikTok Provider Adapter",kind:"authorized-api",status:"configuration-required",supports:["URL validation","format options","short-lived delivery URL"]},
 {id:"youtube",name:"YouTube Provider Adapter",kind:"authorized-api",status:"configuration-required",supports:["URL validation","format options","short-lived delivery URL"]},
 {id:"ssstik",name:"SSSTik Adapter Slot",kind:"external-provider",status:"disabled-pending-authorization",supports:["adapter registration only"]}
] as const;
