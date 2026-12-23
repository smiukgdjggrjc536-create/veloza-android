export type Source=string;
export type JobStatus="processing"|"awaiting_selection"|"ready"|"unsupported"|"failed";
export interface Env{DB:D1Database;ASSETS:Fetcher;BROWSER?:any;GEMINI_API_KEY?:string;GEMINI_MODEL?:string;ADMIN_PASSWORD?:string;TOKEN_SECRET:string;PROVIDER_HOST_ALLOWLIST?:string;DELIVERY_HOST_ALLOWLIST?:string;TEST_MODE?:string;TEST_MEDIA_URL?:string;ENVIRONMENT?:string;FILEBASE_ACCESS_KEY?:string;FILEBASE_SECRET_KEY?:string;BOXLAND_API_KEY?:string;TIKULTRA_API_KEY?:string;}
export interface ProviderOption{id:string;label:string;mimeType:string;estimatedBytes:number|null;}
export interface ProviderRow{source:string;display_name:string;endpoint:string|null;enabled:number;authorization_note:string|null;}
