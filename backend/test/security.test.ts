import {describe,expect,it} from "vitest";
import {allowedEndpoint,isTestMode,validDeliveryUrl,validSourceUrl} from "../src/security";
import type {Env} from "../src/types";
describe("source URL validation",()=>{
 it("accepts TikTok and YouTube hostnames",()=>{expect(validSourceUrl("https://www.tiktok.com/@creator/video/123","tiktok")).toBe(true);expect(validSourceUrl("https://youtu.be/abc123","youtube")).toBe(true);expect(validSourceUrl("https://www.youtube.com/watch?v=abc123","youtube")).toBe(true);});
 it("rejects unknown source types and rejects insecure or credential URLs",()=>{expect(validSourceUrl("https://cdn.example.net/video/1","custom")).toBe(false);expect(validSourceUrl("http://youtube.com/watch?v=abc","youtube")).toBe(false);expect(validSourceUrl("https://user:pass@tiktok.com/video/1","tiktok")).toBe(false);});
});
describe("provider and delivery configuration",()=>{
 it("recognizes explicit test mode only",()=>{expect(isTestMode({TEST_MODE:"true"} as Env)).toBe(true);expect(isTestMode({TEST_MODE:"false"} as Env)).toBe(false);});
 it("requires HTTPS and exact provider hostname",()=>{const env={PROVIDER_HOST_ALLOWLIST:"api.example.com"} as Env;expect(allowedEndpoint("https://api.example.com/v1/resolve",env)).toBe("https://api.example.com/v1/resolve");expect(()=>allowedEndpoint("http://api.example.com",env)).toThrow();expect(()=>allowedEndpoint("https://api.example.com.evil.test",env)).toThrow();});
 it("requires exact delivery hostname in live mode",()=>{const env={TEST_MODE:"false",DELIVERY_HOST_ALLOWLIST:"cdn.example.com"} as Env;expect(validDeliveryUrl("https://cdn.example.com/file.mp4",env)).toBe(true);expect(validDeliveryUrl("https://cdn.example.com.evil.test/file.mp4",env)).toBe(false);expect(validDeliveryUrl("http://cdn.example.com/file.mp4",env)).toBe(false);expect(validDeliveryUrl("https://user:pass@cdn.example.com/file.mp4",env)).toBe(false);});
 it("validates provider media hosts in test and live modes",()=>{const env={TEST_MODE:"true"} as Env;expect(validDeliveryUrl("https://cdn.example.com/video.mp4",{DELIVERY_HOST_ALLOWLIST:"cdn.example.com"} as Env)).toBe(true);expect(validDeliveryUrl("https://127.0.0.1/file.mp4",{DELIVERY_HOST_ALLOWLIST:"127.0.0.1"} as Env)).toBe(false);});
});