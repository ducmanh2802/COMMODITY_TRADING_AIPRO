import { test, expect, type Page } from '@playwright/test';

/** Trend board (analysis hub). The API is mocked with page.route: data is a labelled test fixture, not market data. */
const ONBOARDING_KEY = 'ctap.onboardingDone';
const IDS = ['PRICE_VS_EMA50', 'PRICE_VS_EMA200', 'EMA20_SLOPE', 'ADX_DI', 'MACD_SIGNAL', 'DONCHIAN_20', 'TSMOM_12M'] as const;

const stats = (h: number, n: number, pctUp: number) => ({ horizon: h, n, pctUp, medianPct: 0.5, p10Pct: -3, p90Pct: 4, lowSample: n < 30 });

function voteRow(symbol: string, name: string, label: 'UP' | 'DOWN' | 'SIDEWAYS', score: number, c20: number, u20: number, n: number, extra: Record<string, unknown> = {}) {
  const dir = label === 'UP' ? 'up' : label === 'DOWN' ? 'down' : 'flat';
  const rules = IDS.map((id, i) => ({ id, direction: i === 4 && label === 'DOWN' ? 'up' : dir, value: [0.03, 0.06, 0.8, 26, 0.4, 0.5, 0.1][i] }));
  const abs = Math.abs(score);
  return {
    symbol, exchange: 'TEST', name, timeframe: 'D1', hasData: true, reason: null, status: 'HISTORICAL',
    sourceQuality: null, source: 'Dữ liệu kiểm thử (không phải thị trường)', rollUnadjusted: false,
    completeCandleCount: 800, lastClose: 100, lastTimestamp: '2025-10-27T00:00:00.000Z',
    vote: { rules, ups: label === 'UP' ? 6 : 1, downs: label === 'DOWN' ? 5 : 0, flats: label === 'SIDEWAYS' ? 7 : 1, availableRules: 7, score, label, strength: label === 'SIDEWAYS' || abs <= 2 ? 'weak' : abs === 3 ? 'moderate' : 'strong' },
    baseRates: { bucket: label, conditional: { h5: stats(5, n, 50), h20: stats(20, n, c20) }, unconditional: { h5: stats(5, 900, 50), h20: stats(20, 900, u20) }, overlappingWindows: true, inSampleOnly: true },
    edgeH5: 0, edgeH20: c20 - u20, band20: { low: 92, high: 108 }, swingHigh: 110, swingLow: 90,
    ...extra,
  };
}

const BOARD = {
  timeframe: 'D1', asOf: '2025-10-27T10:00:00.000Z', stale: false,
  rows: [
    voteRow('GC', 'Vàng (thử)', 'UP', 6, 66, 57, 400, { sourceQuality: 'UNOFFICIAL', rollUnadjusted: true }),
    voteRow('CL', 'Dầu thô (thử)', 'DOWN', -3, 70, 57, 759),
    voteRow('ZW', 'Lúa mì (thử)', 'SIDEWAYS', 0, 58, 57, 12),
    {
      symbol: 'HO', exchange: 'TEST', name: 'Dầu sưởi (thử)', timeframe: 'D1', hasData: false, reason: 'No candles provided.', reasonCode: 'NO_CANDLES',
      status: 'UNAVAILABLE', sourceQuality: null, source: null, rollUnadjusted: false, completeCandleCount: 0, lastClose: null, lastTimestamp: null,
      vote: null, baseRates: null, edgeH5: null, edgeH20: null, band20: null, swingHigh: null, swingLow: null,
    },
  ],
};

async function open(page: Page, handler?: (route: import('@playwright/test').Route) => Promise<void>) {
  await page.addInitScript((k) => { try { localStorage.setItem(k, '1'); } catch { /* ignore */ } }, ONBOARDING_KEY);
  await page.route('**/api/analysis/trend-board**', handler ?? ((route) => route.fulfill({ json: BOARD })));
  await page.goto('/bang-xu-huong');
  await expect(page.getByTestId('trend-board')).toBeVisible({ timeout: 20_000 });
}

test('renders rows, chips, dots, honesty box and the no-data row', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { name: 'Bảng xu hướng các mã' })).toBeVisible();
  await expect(page.getByTestId('tbd-honesty')).toContainText('không phải dự báo');
  await expect(page.getByTestId('tbd-honesty')).toContainText('chưa điều chỉnh roll');
  const rows = page.getByTestId('tbd-list').getByRole('listitem');
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-chip')).toHaveAttribute('data-label', 'UP');
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-chip')).toContainText('Tăng (mạnh)');
  await expect(page.getByTestId('tbd-row-CL').getByTestId('tbd-chip')).toHaveAttribute('data-label', 'DOWN');
  await expect(page.getByTestId('tbd-row-CL').getByTestId('tbd-score')).toContainText('−3/7');
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-dots').locator('span[data-dir]')).toHaveCount(7);
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-up20')).toContainText('66%');
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-up20')).toContainText('57%');
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-edge')).toContainText('+9 điểm %');
  await expect(page.getByTestId('tbd-row-ZW').getByTestId('tbd-edge')).toContainText('nhỏ, ít giá trị dự đoán');
  await expect(page.getByTestId('tbd-row-ZW')).toContainText('ít mẫu, không đáng tin');
  await expect(page.getByTestId('tbd-row-GC').getByTestId('tbd-band')).toContainText('92,00');
  await expect(page.getByTestId('tbd-row-GC')).toContainText('không chính thức');
  const nodata = page.getByTestId('tbd-nodata');
  await expect(nodata).toContainText('Chưa có dữ liệu (1)');
  await expect(nodata.getByTestId('tbd-reason')).toContainText('Chưa có nến nào');
  await expect(nodata).not.toContainText('No candles provided');
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
});

test('filters Tăng / Giảm / Đi ngang and sorts', async ({ page }) => {
  await open(page);
  await page.getByTestId('tbd-filter-DOWN').click();
  await expect(page.getByTestId('tbd-row-CL')).toBeVisible();
  await expect(page.getByTestId('tbd-row-GC')).toHaveCount(0);
  await expect(page.getByTestId('tbd-nodata')).toHaveCount(0);
  await page.getByTestId('tbd-filter-SIDEWAYS').click();
  await expect(page.getByTestId('tbd-row-ZW')).toBeVisible();
  await expect(page.getByTestId('tbd-row-CL')).toHaveCount(0);
  await page.getByTestId('tbd-filter-UP').click();
  await expect(page.getByTestId('tbd-row-GC')).toBeVisible();
  await page.getByTestId('tbd-filter-all').click();
  const order = () => page.getByTestId('tbd-list').getByTestId('tbd-symbol').allTextContents();
  expect(await order()).toEqual(['GC', 'ZW', 'CL']); // score desc: 6, 0, -3
  await page.getByTestId('tbd-sort-symbol').click();
  expect(await order()).toEqual(['CL', 'GC', 'ZW']);
  await page.getByTestId('tbd-sort-edge').click();
  expect(await order()).toEqual(['CL', 'GC', 'ZW']); // edge desc: 13, 9, 1
});

test('tap a row to expand the plain-language explanation, link opens technical view', async ({ page }) => {
  await open(page);
  const row = page.getByTestId('tbd-row-CL');
  const btn = row.locator('button[aria-controls="tbd-panel-CL"]');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await btn.click();
  const panel = page.getByTestId('tbd-explain-CL');
  await expect(panel).toContainText('Xu hướng: Giảm vừa (−3/7)');
  await expect(panel).toContainText('70% số lần (mức bình thường 57%, n=759)');
  await expect(panel).toContainText('thường không kéo dài');
  await expect(panel).toContainText('không phải dự báo hay khuyến nghị');
  await expect(row.locator('button[aria-controls="tbd-panel-CL"]')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('tbd-row-ZW').locator('button[aria-controls="tbd-panel-ZW"]').click();
  await expect(page.getByTestId('tbd-explain-ZW')).toContainText('Mẫu ít (n<30)');
  await expect(page.getByTestId('tbd-explain-CL')).toHaveCount(0);
  await page.getByTestId('tbd-explain-ZW').getByRole('button', { name: /Mở phân tích kỹ thuật ZW/ }).click();
  await expect(page).not.toHaveURL(/bang-xu-huong/);
});

test('"Xem giải thích" how-to-read details is collapsed by default', async ({ page }) => {
  await open(page);
  const d = page.getByTestId('tbd-how');
  await expect(d.getByText('Biên ±1σ là độ rộng')).toBeHidden();
  await d.locator('summary').click();
  await expect(d.getByText(/Biên ±1σ là độ rộng/)).toBeVisible();
});

test('server error shows a friendly message and retry recovers', async ({ page }) => {
  let calls = 0;
  await open(page, (route) => {
    calls += 1;
    return calls === 1 ? route.fulfill({ status: 500, json: { error: 'x' } }) : route.fulfill({ json: BOARD });
  });
  await page.getByTestId('tbd-error').getByRole('button', { name: /Thử lại/ }).click();
  await expect(page.getByTestId('tbd-row-GC')).toBeVisible();
});

test('command palette lists the page', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('xu hướng');
  await expect(page.getByRole('option', { name: /Bảng xu hướng/ }).first()).toBeVisible();
});

test.describe('mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('cards: no horizontal overflow, tap targets >= 40px', async ({ page }) => {
    await open(page);
    await page.getByTestId('tbd-row-GC').locator('button[aria-controls="tbd-panel-GC"]').click();
    await expect(page.getByTestId('tbd-explain-GC')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const loc of [
      page.getByTestId('tbd-filter-UP'),
      page.getByTestId('tbd-sort-score'),
      page.getByTestId('tbd-row-CL').locator('button[aria-controls="tbd-panel-CL"]'),
      page.getByRole('button', { name: /Mở phân tích kỹ thuật GC/ }),
    ]) {
      const box = await loc.boundingBox();
      expect(box && box.height).toBeGreaterThanOrEqual(39.5);
    }
  });
});
