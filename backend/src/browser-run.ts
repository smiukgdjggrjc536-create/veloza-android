import { launch } from "@cloudflare/playwright";

/**
 * Isolated Cloudflare-only module. Keeping the package import here lets
 * the Worker bundler resolve it while Node/Vitest does not load it unless
 * the Browser Run test route is actually invoked.
 */
export async function runBrowserSmokeTest(binding: any) {
  const browser = await launch(binding);
  try {
    const page = await browser.newPage();
    await page.goto("https://example.com", {
      waitUntil: "domcontentloaded",
      timeout: 12000,
    });
    return {
      ok: true,
      configured: true,
      title: (await page.title()).slice(0, 120),
      engine: "Cloudflare Browser Run / Playwright",
    };
  } finally {
    await browser.close();
  }
}
