import { test, expect, type Page } from '@playwright/test';
import { MODULE_SLUGS } from '../../src/shared/utils/routes';

// D15: every route renders real content with no uncaught JS errors / 5xx / failed own requests.
// Hub tabs are not URL-addressable (state only), so routes = MODULE_SLUGS.
const ROUTES = Object.values(MODULE_SLUGS).map((s) => '/' + s);
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];
// ErrorBoundary title (vi + en) from src/i18n/dict/core.ts.
const ERROR_FALLBACK = /Đã xảy ra lỗi giao diện|Terminal Runtime Guard Triggered/;

// Allow-list (explicit, with reasons):
//  - Third-party hosts are unreachable/blocked in the test env; their failures are handled by the app.
//  - Browser logs "Failed to load resource" console errors for any non-2xx response; real 5xx are
//    asserted separately via response status, so the generic console line is ignored.
const isOwn = (url: string, base: string) => url.startsWith(base);
const BENIGN_CONSOLE = [/Failed to load resource/i];

async function visit(page: Page, route: string, origin: string) {
  const errors: string[] = [];
  const failed: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (BENIGN_CONSOLE.some((r) => r.test(t))) return;
    errors.push(`console: ${t.slice(0, 300)}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (!isOwn(u, origin)) return; // third-party unreachable in test env: allowed
    const why = r.failure()?.errorText ?? '';
    if (/ERR_ABORTED|NS_BINDING_ABORTED/.test(why)) return; // navigation/unmount cancellations
    failed.push(`requestfailed: ${u} ${why}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 500 && isOwn(r.url(), origin)) failed.push(`${r.status()}: ${r.url()}`);
  });
  await page.addInitScript(() => { try { localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ } });
  await page.goto(route);
  const main = page.locator('main').first();
  await expect(main).toBeVisible();
  await expect.poll(async () => ((await main.innerText()) ?? '').trim().length, { timeout: 15_000 }).toBeGreaterThan(40);
  await page.waitForTimeout(1500); // let lazy data fetches settle
  return { errors, failed };
}

for (const vp of VIEWPORTS) {
  for (const route of ROUTES) {
    test(`smoke ${route} @${vp.width}`, async ({ page, baseURL }) => {
      await page.setViewportSize(vp);
      const { errors, failed } = await visit(page, route, baseURL ?? 'http://localhost');
      await expect(page.getByText(ERROR_FALLBACK)).toHaveCount(0);
      expect(errors, 'console/page errors').toEqual([]);
      expect(failed, 'failed own requests / 5xx').toEqual([]);
    });
  }
}
