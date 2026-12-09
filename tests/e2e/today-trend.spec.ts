import { test, expect, type Page } from '@playwright/test';

type Label = 'UP' | 'DOWN' | 'SIDEWAYS';
function row(symbol: string, label: Label, score: number) {
  return {
    symbol, exchange: 'X', name: `Name ${symbol}`, timeframe: 'D1', hasData: true, reason: null, status: 'HISTORICAL', sourceQuality: null,
    source: 's', rollUnadjusted: false, completeCandleCount: 800, lastClose: 10, lastTimestamp: '2025-01-01T00:00:00Z',
    vote: { rules: [], ups: 4, downs: 1, flats: 2, availableRules: 7, score, label, strength: 'strong' },
    baseRates: null, edgeH5: null, edgeH20: null, band20: null, swingHigh: null, swingLow: null,
  };
}
const BOARD = {
  timeframe: 'D1', asOf: '2025-01-01T00:00:00Z', stale: false,
  rows: [row('AA', 'UP', 6), row('BB', 'DOWN', -5), row('CC', 'UP', 2), row('DD', 'SIDEWAYS', 0), row('EE', 'DOWN', -4)],
};

async function load(page: Page, opts: { board?: unknown; fail?: boolean; watch?: string[] } = {}) {
  await page.route('**/api/analysis/trend-board*', (route) =>
    opts.fail ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }) : route.fulfill({ json: opts.board ?? BOARD }),
  );
  await page.addInitScript((watch) => {
    try {
      window.localStorage.setItem('ctap.onboardingDone', '1');
      if (watch) {
        const items = watch.map((s) => ({ instrumentId: s, note: '', zone: null, createdAt: '2025-01-01T00:00:00Z', lastTriggeredAt: null, inZone: null }));
        window.localStorage.setItem('ctap.watchlist', JSON.stringify({ version: 1, items }));
      }
    } catch { /* ignore */ }
  }, opts.watch);
  await page.goto('/');
  await expect(page.locator('main').first()).toBeVisible();
}

test('Today trend card: counts, top 3 by |score| with headline, honesty line, watchlist labels', async ({ page }) => {
  await load(page, { watch: ['DD', 'CC'] });
  const card = page.getByTestId('today-trend');
  await card.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('today-trend-count-UP')).toHaveText('2');
  await expect(page.getByTestId('today-trend-count-DOWN')).toHaveText('2');
  await expect(page.getByTestId('today-trend-count-SIDEWAYS')).toHaveText('1');
  // top 3 by |score|: AA(6), BB(-5), EE(-4); CC(2) is not in the top list
  await expect(card.locator('ul').nth(1).locator('li')).toHaveCount(3);
  await expect(card.getByTestId('today-trend-sym-AA').first()).toContainText(/Xu hướng: Tăng mạnh/);
  await expect(card.getByTestId('today-trend-honest')).toContainText('không phải dự báo');
  const watch = page.getByTestId('today-trend-watch');
  await expect(watch.locator('li')).toHaveCount(2);
  await expect(watch.locator('li').first()).toContainText(/DD.*Đi ngang/);
  expect((await page.getByTestId('today-trend-board').boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

test('Today trend card: server error shows a quiet fallback, page keeps working', async ({ page }) => {
  await load(page, { fail: true });
  await page.getByTestId('today-trend').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('today-trend-fallback')).toBeVisible();
  await expect(page.getByTestId('today-continue')).toBeVisible();
  await expect(page.getByTestId('today-trend-board')).toBeVisible();
});

test('Today trend card: links go to the trend board and the technical view', async ({ page }) => {
  await load(page);
  await page.getByTestId('today-trend').scrollIntoViewIfNeeded();
  await page.getByTestId('today-trend-board').click();
  await expect(page).toHaveURL(/bang-xu-huong/);
  await expect(page.getByTestId('trend-board')).toBeVisible();

  await page.goto('/');
  await page.getByTestId('today-trend').scrollIntoViewIfNeeded();
  await page.getByTestId('today-trend-sym-AA').first().click();
  await expect(page).toHaveURL(/ky-thuat/);
});

test('Today trend card: mobile 390px has no horizontal overflow and 40px taps', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, { watch: ['CC'] });
  await page.getByTestId('today-trend').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('today-trend-count-UP')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  for (const id of ['today-trend-board', 'today-trend-sym-AA']) {
    expect((await page.getByTestId(id).first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
});
