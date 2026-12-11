import { test, type Page } from '@playwright/test';

// Opt-in LCP measurement (mobile viewport, 4x CPU throttle). Run: PERF_LCP=1 npx playwright test perf-lcp
// Skipped by default so CI is never flaky; prints a median table instead of asserting tight budgets.
const ROUTES: Array<[string, string]> = [
  ['today', '/'],
  ['academy', '/hoc-vien'],
  ['charts', '/bieu-do'],
  ['markets', '/bang-gia'],
  ['market-hub', '/thi-truong'],
  ['world/weather', '/the-gioi'],
  ['explorer', '/kham-pha'],
  ['paper', '/giao-dich-thu'],
];
const RUNS = Number(process.env.PERF_RUNS) || 3;

async function measure(page: Page, path: string) {
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let bytes = 0;
  let js = 0;
  let reqs = 0;
  client.on('Network.loadingFinished', () => {});
  await client.send('Network.enable');
  const types = new Map<string, string>();
  client.on('Network.responseReceived', (e) => types.set(e.requestId, e.type));
  client.on('Network.loadingFinished', (e) => {
    reqs++;
    bytes += e.encodedDataLength;
    if (types.get(e.requestId) === 'Script') js += e.encodedDataLength;
  });
  await page.addInitScript(() => {
    try { window.localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ }
    (window as unknown as { __lcp: unknown }).__lcp = null;
    new PerformanceObserver((l) => {
      const e = l.getEntries().at(-1) as PerformanceEntry & { element?: Element; url?: string; size: number };
      (window as unknown as { __lcp: unknown }).__lcp = {
        t: e.startTime,
        tag: e.element?.tagName ?? '?',
        what: e.url || (e.element?.textContent ?? '').trim().slice(0, 50),
      };
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto(path, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const lcp = await page.evaluate(() => (window as unknown as { __lcp: { t: number; tag: string; what: string } | null }).__lcp);
  return { lcp: lcp?.t ?? -1, el: lcp ? `${lcp.tag}:${lcp.what}` : '', js: js / 1024, reqs, kb: bytes / 1024 };
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

test.describe('perf LCP (opt-in)', () => {
  test.skip(!process.env.PERF_LCP, 'set PERF_LCP=1 to run');
  test('LCP table', async ({ browser }) => {
    test.setTimeout(600_000);
    const rows: string[] = [];
    for (const [name, path] of ROUTES) {
      const res = [];
      for (let i = 0; i < RUNS; i++) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        res.push(await measure(page, path));
        await ctx.close();
      }
      rows.push(`${name.padEnd(14)} LCP=${median(res.map((r) => r.lcp)).toFixed(0)}ms js=${median(res.map((r) => r.js)).toFixed(0)}KB req=${median(res.map((r) => r.reqs))} total=${median(res.map((r) => r.kb)).toFixed(0)}KB el=${res[0].el}`);
    }
    console.log('\n' + rows.join('\n'));
  });
});
