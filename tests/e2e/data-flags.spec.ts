import { test, expect, type Page } from '@playwright/test';

/** Data-flag explanations. API mocked with page.route: values are labelled test fixtures, not market data. */
const ONBOARDING_KEY = 'ctap.onboardingDone';

async function mockQuotes(page: Page) {
  await page.addInitScript((k) => { try { localStorage.setItem(k, '1'); } catch { /* ignore */ } }, ONBOARDING_KEY);
  await page.route('**/api/market/quotes', (route) =>
    route.fulfill({
      json: {
        quotes: ['CL', 'GC', 'ZC'].map((symbol) => ({
          symbol, exchange: 'TEST', contractMonth: null, price: 100, bid: null, ask: null, volume: null, openInterest: null,
          currency: 'USD', unit: '', source: 'e2e-fixture', timestamp: new Date().toISOString(), retrievedAt: new Date().toISOString(),
          status: 'DELAYED', delayMinutes: 15, sourceQuality: 'UNOFFICIAL', consistencyFlag: 'ROLL_MISMATCH',
        })),
      },
    }),
  );
}

test('badge opens plain-language explanation, Escape closes and returns focus', async ({ page }) => {
  await mockQuotes(page);
  await page.goto('/bang-gia');
  const trigger = page.locator('[data-testid=data-flag-trigger]:visible', { hasText: 'Giá trễ ~15 phút' }).first();
  await expect(trigger).toHaveText('Giá trễ ~15 phút', { timeout: 20_000 });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const pop = page.getByTestId('data-flag-popover');
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('Giá trễ');
  await expect(pop).toContainText('15 phút');
  await expect(pop).toContainText('không chính thức');
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('ROLL_MISMATCH flag is explained on the quote row', async ({ page }) => {
  await mockQuotes(page);
  await page.goto('/bang-gia');
  const trigger = page.locator('[data-testid=data-flag-trigger]:visible', { hasText: 'Giá trễ ~15 phút' }).first();
  await expect(trigger).toBeVisible({ timeout: 20_000 });
  await trigger.click();
  await expect(page.getByTestId('data-flag-popover')).toContainText('hai hợp đồng khác nhau');
  await page.mouse.click(5, 5);
  await expect(page.getByTestId('data-flag-popover')).toHaveCount(0);
});

test('legend under market watch lists the labels', async ({ page }) => {
  await mockQuotes(page);
  await page.goto('/bang-gia');
  const legend = page.getByTestId('data-flag-legend');
  await expect(legend).toBeVisible({ timeout: 20_000 });
  await legend.locator('summary').click();
  await expect(legend).toContainText('Giá cũ');
  await expect(legend).toContainText('bình quân tháng');
});

test.describe('mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test('trend-board badge: popover inside viewport, target >= 40px, no horizontal overflow', async ({ page }) => {
    await page.addInitScript((k) => { try { localStorage.setItem(k, '1'); } catch { /* ignore */ } }, ONBOARDING_KEY);
    const row = {
      symbol: 'GC', exchange: 'TEST', name: 'Vàng (thử)', timeframe: 'D1', hasData: false, reason: 'Dữ liệu kiểm thử', status: 'STALE',
      sourceQuality: 'UNOFFICIAL', source: 'Dữ liệu kiểm thử (không phải thị trường)', rollUnadjusted: true, completeCandleCount: 0,
      lastClose: null, lastTimestamp: null, vote: null, baseRates: null, edgeH5: null, edgeH20: null, band20: null, swingHigh: null, swingLow: null,
    };
    await page.route('**/api/analysis/trend-board**', (route) => route.fulfill({ json: { timeframe: 'D1', asOf: '2025-10-27T10:00:00.000Z', stale: false, rows: [row] } }));
    await page.goto('/bang-xu-huong');
    const trigger = page.locator('[data-testid=data-flag-trigger]:visible').first();
    await expect(trigger).toBeVisible({ timeout: 20_000 });
    const box = await trigger.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(39.5);
    await trigger.click();
    const pop = page.getByTestId('data-flag-popover');
    await expect(pop).toBeVisible();
    await expect(pop).toContainText('chưa cập nhật quá ngưỡng');
    await expect(pop).toContainText('Chưa điều chỉnh khi chuyển hợp đồng');
    const pb = await pop.boundingBox();
    expect(pb!.x).toBeGreaterThanOrEqual(0);
    expect(pb!.x + pb!.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});
