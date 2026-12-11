import { test, expect, type Page } from '@playwright/test';
import { MODULE_SLUGS } from '../../src/shared/utils/routes';

// D16: every module route degrades gracefully when own-origin /api fails (HTTP 500 or network down).
// /api/status stays real (drives capabilities).
const ROUTES = Object.values(MODULE_SLUGS).map((s) => '/' + s);
test.describe.configure({ mode: 'parallel' });
const ERROR_FALLBACK = /Đã xảy ra lỗi giao diện|Terminal Runtime Guard Triggered/;
const MESSAGE = /lỗi|không (thể )?(tải|kết nối|khả dụng|có dữ liệu|có)|chưa có|thử lại|tạm (thời )?(không|thiếu)|mất kết nối|ngoại tuyến|offline|trống|không đủ|chưa (tải|kết nối)|thiếu dữ liệu|không truy cập/i;
const LOADING_TEXT = /Đang (tải|kiểm tra|nạp|xử lý|chuẩn bị|lấy|đọc)/i;
const LOADING_SEL = '[aria-busy="true"], [role="progressbar"], .animate-spin, .animate-pulse, .skeleton, [class*="skeleton"]';

type Mode = 'http500' | 'abort';

async function setup(page: Page, mode: Mode, origin: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  await page.addInitScript(() => { try { localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ } });
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (!route.request().url().startsWith(origin) || url.pathname === '/api/status' || url.pathname === '/api/health') return route.continue();
    if (mode === 'abort') return route.abort('failed');
    return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'x' }) });
  });
  return errors;
}

async function check(page: Page, route: string, errors: string[]) {
  await page.goto(route);
  const main = page.locator('main').first();
  await expect(main).toBeVisible();
  await expect.poll(async () => ((await main.innerText()) ?? '').trim().length, { timeout: 15_000 }).toBeGreaterThan(40);
  // settle: loading indicators must be gone, or accompanied by an error message, within ~8s
  const settled = async () => {
    const t = ((await main.innerText().catch(() => '')) ?? '').trim();
    const n = await main.locator(LOADING_SEL).evaluateAll((els) =>
      els.filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
    return (n === 0 && !LOADING_TEXT.test(t)) || MESSAGE.test(t);
  };
  await expect.poll(settled, { timeout: 12_000, intervals: [500] }).toBe(true).catch(() => {});
  await page.waitForTimeout(1000);
  await expect(page.getByText(ERROR_FALLBACK)).toHaveCount(0);
  expect(errors, 'uncaught page errors').toEqual([]);
  const text = ((await main.innerText()) ?? '').trim();
  expect(text.length, 'main has content').toBeGreaterThan(40);
  const spinList = await main.locator(LOADING_SEL).evaluateAll((els) =>
    els.filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; })
      .map((e) => `${e.tagName}.${String((e as HTMLElement).className).slice(0, 60)}`));
  const spinning = spinList.length;
  const loadingText = LOADING_TEXT.test(text);
  if (spinning > 0 || loadingText) {
    // still "loading" after 8s: only acceptable alongside an error / unavailable message
    expect(MESSAGE.test(text), `spinner/loading text (${spinning} indicators) with no error message [${spinList.slice(0, 3).join(' | ')}]: ${text.slice(0, 200).replace(/\s+/g, ' ')}`).toBe(true);
  }
  expect(text, 'raw leak').not.toMatch(/\[object Object\]|\bTypeError\b|Cannot read prop|\bNaN\b/);
}

for (const mode of ['http500', 'abort'] as Mode[]) {
  for (const route of ROUTES) {
    test(`api ${mode} ${route} @1280`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const errors = await setup(page, mode, baseURL ?? 'http://localhost');
      await check(page, route, errors);
    });
  }
}

for (const route of ['/', '/' + MODULE_SLUGS.markets, '/' + MODULE_SLUGS.instrument, '/' + MODULE_SLUGS.journal]) {
  test(`api abort ${route} @390`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await setup(page, 'abort', baseURL ?? 'http://localhost');
    await check(page, route, errors);
  });
}
