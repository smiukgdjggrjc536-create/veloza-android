import { describe, expect, it } from "vitest";
import { allowedEndpoint, isTestMode, validSourceUrl } from "../src/security";
import type { Env } from "../src/types";

describe("source URL validation", () => {
  it("accepts TikTok and YouTube hostnames for test jobs", () => {
    expect(validSourceUrl("https://www.tiktok.com/@creator/video/123", "tiktok")).toBe(true);
    expect(validSourceUrl("https://youtu.be/abc123", "youtube")).toBe(true);
    expect(validSourceUrl("https://www.youtube.com/watch?v=abc123", "youtube")).toBe(true);
  });
  it("rejects mismatched, insecure and lookalike hosts", () => {
    expect(validSourceUrl("https://youtu.be/abc", "tiktok")).toBe(false);
    expect(validSourceUrl("http://youtube.com/watch?v=abc", "youtube")).toBe(false);
    expect(validSourceUrl("https://youtube.com.evil.example/watch", "youtube")).toBe(false);
    expect(validSourceUrl("https://user:pass@tiktok.com/video/1", "tiktok")).toBe(false);
  });
});
describe("provider configuration", () => {
  it("recognizes explicit test mode only", () => {
    expect(isTestMode({ TEST_MODE: "true" } as Env)).toBe(true);
    expect(isTestMode({ TEST_MODE: "false" } as Env)).toBe(false);
  });
  it("requires HTTPS and an exact allowlisted hostname", () => {
    const env={PROVIDER_HOST_ALLOWLIST:"api.example.com"} as Env;
    expect(allowedEndpoint("https://api.example.com/v1/resolve",env)).toBe("https://api.example.com/v1/resolve");
    expect(()=>allowedEndpoint("http://api.example.com",env)).toThrow();
    expect(()=>allowedEndpoint("https://api.example.com.evil.test",env)).toThrow();
  });
});
