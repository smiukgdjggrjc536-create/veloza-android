import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveJob, selectOption } from "../src/providers";
import type { Env } from "../src/types";

const env = (extra: Record<string, unknown> = {}) => ({
  TEST_MODE: "false",
  BOXLAND_API_KEY: "boxland-test-key",
  TIKULTRA_API_KEY: "tikultra-test-key",
  ...extra
}) as unknown as Env;

afterEach(() => vi.unstubAllGlobals());

describe("TikTok provider adapters", () => {
  it("uses Boxland first and maps its real format links", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({
      type: "video",
      formats: [
        { id: "hd", label: "HD", kind: "video", ext: "mp4", size: 1024, download_url: "https://boxland.app/api/v1/video/download?sig=abc" },
        { id: "audio", label: "Audio", kind: "audio", ext: "m4a", size: 256, download_url: "https://boxland.app/api/v1/video/download?sig=def" }
      ]
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await resolveJob(env(), "tiktok", "https://www.tiktok.com/@demo/video/123", "job-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("boxland.app/api/v1/video/info");
    expect(result?.options).toHaveLength(2);
    expect(JSON.parse(result!.providerJobId!).provider).toBe("boxland");
  });

  it("falls back to TikUltra when Boxland fails", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).includes("boxland.app")
      ? new Response("{}", { status: 503 })
      : new Response(JSON.stringify({
          download_url: "https://v45.tiktokcdn-us.com/video/sample.mp4",
          play_url_no_watermark: "https://v45.tiktokcdn-us.com/video/sample.mp4",
          duration_ms: 12000
        }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await resolveJob(env(), "tiktok", "https://vm.tiktok.com/abc/", "job-2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("api.tikultra.com/v1/video/no-watermark");
    expect(result?.options[0].id).toBe("tikultra-no-watermark");
    expect(JSON.parse(result!.providerJobId!).provider).toBe("tikultra");
  });

  it("fails closed when neither provider secret exists", async () => {
    await expect(resolveJob(env({ BOXLAND_API_KEY: undefined, TIKULTRA_API_KEY: undefined }), "tiktok", "https://www.tiktok.com/@demo/video/123", "job-3"))
      .rejects.toThrow("TIKTOK_PROVIDER_SECRETS_NOT_CONFIGURED");
  });

  it("returns only the selected provider's validated media URL", async () => {
    const job = { id: "job-4", provider_job_id: JSON.stringify({
      provider: "tikultra",
      links: [{ id: "tikultra-no-watermark", url: "https://v45.tiktokcdn-us.com/video/sample.mp4", mimeType: "video/mp4" }]
    }) };
    const result = await selectOption(env(), "tiktok", job, "tikultra-no-watermark");
    expect(result.downloadUrl).toBe("https://v45.tiktokcdn-us.com/video/sample.mp4");
    await expect(selectOption(env(), "tiktok", job, "not-a-real-option")).rejects.toThrow("INVALID_OPTION");
  });
});
