export type Source=string;
export type JobStatus="processing"|"awaiting_selection"|"ready"|"unsupported"|"failed";
export interface Env{
 DB:D1Database;ASSETS:Fetcher;BROWSER?:any;GEMINI_API_KEY?:string;GEMINI_MODEL?:string;
 ADMIN_PASSWORD?:string;TOKEN_SECRET:string;PROVIDER_HOST_ALLOWLIST?:string;DELIVERY_HOST_ALLOWLIST?:string;
 TEST_MODE?:string;ENVIRONMENT?:string;FILEBASE_ACCESS_KEY?:string;FILEBASE_SECRET_KEY?:string;
 VELOZA_APP_API_KEY?:string;FASTSAVER_API_KEY?:string;YT_DLP_BASE_URL?:string;YT_DLP_API_KEY?:string;
 [key:string]:any;
}
export interface ProviderOption{id:string;label:string;mimeType:string;estimatedBytes:number|null;}
