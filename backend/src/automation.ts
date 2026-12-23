import type { Env } from "./types";

export async function testGemini(env:Env){
 if(!env.GEMINI_API_KEY)return {ok:false,configured:false,error:"GEMINI_API_KEY_NOT_CONFIGURED"};
 const model=(env.GEMINI_MODEL||"gemini-3.5-flash-lite").trim();
 if(!/^[a-zA-Z0-9._-]{1,80}$/.test(model))throw new Error("INVALID_GEMINI_MODEL");
 // Gemini 3.5 Flash-Lite is tested through the recommended Interactions API.
 const response=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({model,input:"Reply with exactly: VELOZA GEMINI CONNECTION OK",store:false}),signal:AbortSignal.timeout(12000)});
 const data:any=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(typeof data?.error?.message==="string"?"GEMINI_API_ERROR: "+data.error.message:"GEMINI_API_ERROR");
 const reply=data?.steps?.filter((step:any)=>step?.type==="model_output").flatMap((step:any)=>Array.isArray(step.content)?step.content:[]).filter((part:any)=>part?.type==="text").map((part:any)=>part.text||"").join("").trim()||"";
 if(data?.status==="failed")throw new Error("GEMINI_INTERACTION_FAILED");
 return {ok:true,configured:true,model,reply:reply.slice(0,120),api:"Interactions API"};
}

export async function testBrowser(env:Env){
 if(!env.BROWSER) return {ok:false,configured:false,error:"BROWSER_BINDING_NOT_CONFIGURED"};
 // Import a local module so Wrangler can bundle the Cloudflare-only package.
 // A variable-based package import is left unresolved at runtime in Workers.
 const {runBrowserSmokeTest}=await import("./browser-run");
 return await runBrowserSmokeTest(env.BROWSER);
}

export const adapterCatalog=[
 {id:"tiktok",name:"TikTok Provider Adapter",kind:"authorized-api",status:"configuration-required",supports:["URL validation","format options","short-lived delivery URL"]},
 {id:"youtube",name:"YouTube Provider Adapter",kind:"authorized-api",status:"configuration-required",supports:["URL validation","format options","short-lived delivery URL"]},
 {id:"ssstik",name:"SSSTik Adapter Slot",kind:"external-provider",status:"disabled-pending-authorization",supports:["adapter registration only"]}
] as const;
