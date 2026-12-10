import { test, expect, type Page } from '@playwright/test';

/**
 * Trend outlook card (Technical view). The API is mocked with page.route: data is a labelled test fixture,
 * not market data.
 */
const ONBOARDING_KEY = 'ctap.onboardingDone';
const HONESTY = 'Đây không phải dự báo chắc chắn và không phải khuyến nghị mua bán. Tỷ lệ quá khứ có thể không lặp lại.';

const RULE_IDS = ['PRICE_VS_EMA50', 'PRICE_VS_EMA200', 'EMA20_SLOPE', 'ADX_DI', 'MACD_SIGNAL', 'DONCHIAN_20', 'TSMOM_12M'] as const;

const stats = (h: number, n: number, pctUp: number, med: number, p10: number, p90: number) => ({
  horizon: h, n, pctUp, medianPct: med, p10Pct: p10, p90Pct: p90, lowSample: n < 30,
});
const band = (h: number, c: number, s: number) => ({
  horizon: h, sigma1Low: c - s, sigma1High: c + s, sigma2Low: c - 2 * s, sigma2High: c + 2 * s,
});

function outlookBody(opts: { lowSample?: boolean; naRule?: boolean } = {}) {
  const lowN = opts.lowSample ? 12 : 140;
  const rules = RULE_IDS.map((id, i) => ({
    id,
    direction: opts.naRule && id === 'TSMOM_12M' ? 'na' : i === 3 ? 'flat' : 'up',
    value: opts.naRule && id === 'TSMOM_12M' ? null : [0.031, 0.062, 0.8, 18.4, 0.52, 0.9, 0.14][i],
  }));
  return {
    instrument: { id: 'COMEX:GC', exchangeSymbol: 'GC' },
    outlook: {
      symbol: 'GC', exchange: 'COMEX', timeframe: 'D1', status: 'HISTORICAL',
      candleCount: 300, completeCandleCount: 300, hasIncompleteTrailingCandle: false,
      lastTimestamp: '2025-10-27T00:00:00.000Z', lastClose: 2600, tsmomLookbackBars: 252,
      vote: { rules, ups: opts.naRule ? 5 : 6, downs: 0, flats: 1, availableRules: opts.naRule ? 6 : 7, score: opts.naRule ? 5 : 6, label: 'UP', strength: 'strong' },
      baseRates: {
        bucket: 'UP',
        conditional: { h5: stats(5, lowN, 58, 0.4, -2.1, 3.2), h20: stats(20, lowN, 63, 1.5, -4.0, 7.5) },
        unconditional: { h5: stats(5, 280, 52, 0.1, -2.6, 2.9), h20: stats(20, 270, 54, 0.6, -5.2, 6.4) },
        overlappingWindows: true, inSampleOnly: true,
      },
      expectedRange: {
        center: 2600, atr14: 30, realizedVol20: 0.011,
        atrBands: [band(5, 2600, 67), band(20, 2600, 134)],
        realizedBands: [band(5, 2600, 64), band(20, 2600, 128)],
      },
      keyLevels: {
        lastSwingHigh: { price: 2680, timestamp: '2025-10-10T00:00:00.000Z' },
        lastSwingLow: { price: 2510, timestamp: '2025-09-22T00:00:00.000Z' },
        pivots: { pivot: 2598, r1: 2620, r2: 2640, r3: 2660, s1: 2570, s2: 2550, s3: 2530 },
      },
    },
    origin: 'SQLITE',
    source: 'Dữ liệu kiểm thử (không phải thị trường)',
  };
}

function candlesBody() {
  const start = Date.parse('2025-01-01T00:00:00Z');
  const candles = Array.from({ length: 200 }, (_, i) => {
    const c = 2300 + i * 1.5 + Math.sin(i / 4) * 12;
    return {
      symbol: 'GC', exchange: 'COMEX', timeframe: 'D1',
      timestamp: new Date(start + i * 86_400_000).toISOString(), retrievedAt: '2025-10-27T00:00:00.000Z',
      open: c - 2, high: c + 5, low: c - 5, close: c, volume: 100, openInterest: null, isComplete: true, source: 'fixture',
    };
  });
  return { candles };
}

async function open(page: Page, handler: (route: import('@playwright/test').Route) => Promise<void>) {
  await page.addInitScript((k) => { try { localStorage.setItem(k, '1'); } catch { /* ignore */ } }, ONBOARDING_KEY);
  await page.route('**/api/analysis/trend-outlook**', handler);
  await page.route('**/api/market/candles/**', (route) => route.fulfill({ json: candlesBody() }));
  await page.goto('/ky-thuat');
  await expect(page.getByTestId('trend-outlook')).toBeVisible({ timeout: 20_000 });
}

test('UP case: gauge, 7 chips, base rates, range, honesty box, explanations', async ({ page }) => {
  await open(page, (route) => route.fulfill({ json: outlookBody() }));
  const card = page.getByTestId('trend-outlook');
  await expect(card.getByRole('heading', { name: 'Xu hướng & triển vọng' })).toBeVisible();

  await expect(page.getByTestId('tro-label')).toHaveText('Tăng (mạnh)');
  const meter = card.getByRole('meter');
  await expect(meter).toHaveAttribute('aria-valuenow', '6');
  await expect(meter).toHaveAttribute('aria-valuemax', '7');

  for (const id of RULE_IDS) await expect(page.getByTestId(`tro-rule-${id}`)).toBeVisible();
  await expect(page.getByTestId('tro-rule-PRICE_VS_EMA50')).toContainText('+3.1%');
  await expect(page.getByTestId('tro-rule-PRICE_VS_EMA50')).toHaveAttribute('data-dir', 'up');
  await expect(page.getByTestId('tro-rule-ADX_DI')).toContainText('ADX 18.4');

  const h5 = page.getByTestId('tro-base-h5');
  await expect(h5.getByText('Tình huống hiện tại')).toBeVisible();
  await expect(h5.getByText('Bình thường')).toBeVisible();
  await expect(h5).toContainText('58% lần tăng');
  await expect(h5).toContainText('n = 140');
  await expect(page.getByTestId('tro-base-h20')).toContainText('63% lần tăng');
  await expect(page.getByTestId('tro-low-sample')).toHaveCount(0);
  await expect(page.getByTestId('tro-base-notes')).toContainText('chưa kiểm tra trên dữ liệu mới');
  await expect(page.getByTestId('tro-base-notes')).toContainText('chồng lên nhau');

  await expect(page.getByTestId('tro-range-disclaimer')).toContainText('không phải hướng đi');
  await expect(page.getByTestId('tro-range-text')).toContainText('2.533,00');
  await page.getByRole('button', { name: 'Sau 20 nến' }).click();
  await expect(page.getByTestId('tro-range-text')).toContainText('Sau 20 nến');
  await expect(page.getByTestId('tro-chart').locator('canvas').first()).toBeVisible();

  await expect(page.getByTestId('tro-honesty')).toHaveText(HONESTY);
  await expect(page.getByTestId('tro-status')).toContainText('Dữ liệu kiểm thử');

  const explain = page.getByTestId('tro-explain-base');
  await explain.locator('summary').click();
  await expect(explain).toContainText('overfitting');
  await expect(explain.getByRole('button', { name: 'Backtest và overfitting' })).toBeVisible();

});

test('indicator dump lives in a collapsible "Chi tiết chỉ báo" section', async ({ page }) => {
  await page.route('**/api/technical/**', (route) =>
    route.fulfill({
      json: {
        snapshot: {
          symbol: 'GC', exchange: 'COMEX', timeframe: 'D1', status: 'HISTORICAL', candleCount: 300, completeCandleCount: 300,
          hasIncompleteTrailingCandle: false, lastTimestamp: '2025-10-27T00:00:00.000Z', lastClose: 2600,
          ema: { ema9: 2590, ema20: 2580, ema50: 2550, ema100: 2500, ema200: 2400 },
          sma: { sma20: 2582, sma50: 2552, sma200: 2410 },
          rsi14: 61.5, macd: { macd: 5, signal: 4, histogram: 1 },
          bollinger: { upper: 2650, middle: 2580, lower: 2510, bandwidthPct: 5.4 }, atr14: 30, atrPct: 1.15,
          adx14: { adx: 28, plusDI: 25, minusDI: 12 }, vwap: null, obv: null,
          pivots: { pivot: 2598, r1: 2620, r2: 2640, r3: 2660, s1: 2570, s2: 2550, s3: 2530 }, fibonacci: null,
          marketStructure: {
            mainTrend: 'UP', shortTermTrend: 'UP', momentum: 'UP', volatility: 'NORMAL', marketRegime: 'TRENDING', structurePattern: 'HH_HL',
            confirmedSwings: [], unconfirmedSwings: [], supportZones: [], resistanceZones: [], bullishInvalidationLevel: null, bearishInvalidationLevel: null,
          },
        },
      },
    }),
  );
  await open(page, (route) => route.fulfill({ json: outlookBody() }));
  const details = page.getByTestId('ta-indicator-details');
  await expect(details).toBeVisible();
  await expect(details.getByText('RSI (14)')).toBeHidden();
  await details.locator('summary').click();
  await expect(details.getByText('RSI (14)')).toBeVisible();
  await expect(page.getByTestId('trend-outlook')).toBeVisible();
});

test('n/a rule is shown as "chưa đủ dữ liệu"', async ({ page }) => {
  await open(page, (route) => route.fulfill({ json: outlookBody({ naRule: true }) }));
  await expect(page.getByTestId('tro-rule-TSMOM_12M')).toContainText('chưa đủ dữ liệu');
  await expect(page.getByTestId('tro-rule-TSMOM_12M')).toHaveAttribute('data-dir', 'na');
  await expect(page.getByRole('meter')).toHaveAttribute('aria-valuemax', '6');
});

test('roll check: detected jumps show adjusted rates, label change and estimate note', async ({ page }) => {
  const body = outlookBody();
  const base = body.outlook.baseRates!;
  (body.outlook as Record<string, unknown>).rollCheck = {
    method: 'EXPIRY_WINDOW_OUTLIER',
    windowBars: 4,
    zThreshold: 3,
    rollsInRange: 50,
    outliers: 40,
    outliersInWindows: 16,
    windowShare: 0.18,
    concentration: 2.2,
    applied: true,
    gaps: [
      { timestamp: '2025-03-14T00:00:00.000Z', returnPct: 3.1 },
      { timestamp: '2025-06-13T00:00:00.000Z', returnPct: -2.4 },
    ],
    adjustedLabel: 'SIDEWAYS',
    adjustedBaseRates: { ...base, bucket: 'SIDEWAYS' },
  };
  await open(page, (route) => route.fulfill({ json: body }));
  const box = page.getByTestId('tro-roll');
  await expect(box).toContainText('Phát hiện 2 ngày');
  await expect(box).toContainText('Sau khi bỏ các khoảng nhảy này');
  await expect(box).toContainText('Đi ngang');
  await expect(box).toContainText('Đây là ước lượng');
});

test('roll check: adjusted headline keeps the raw label visible and live roll gap note shows', async ({ page }) => {
  const body = outlookBody();
  const base = body.outlook.baseRates!;
  (body.outlook as Record<string, unknown>).rollCheck = {
    method: 'EXPIRY_WINDOW_OUTLIER', windowBars: 4, zThreshold: 3, rollsInRange: 50, outliers: 40,
    outliersInWindows: 16, windowShare: 0.18, concentration: 2.2, applied: true,
    gaps: [{ timestamp: '2025-03-14T00:00:00.000Z', returnPct: 3.1 }],
    adjustedLabel: 'DOWN', adjustedBaseRates: { ...base, bucket: 'DOWN' }, headlineAdjusted: true, rawLabel: 'UP',
  };
  (body.outlook as Record<string, unknown>).liveRollGap = { quotePrice: 571.75, lastClose: 539.5, diffPct: 5.98, rollDate: '2026-12-14' };
  await open(page, (route) => route.fulfill({ json: body }));
  await expect(page.getByTestId('tro-roll-raw')).toContainText('chưa điều chỉnh cuộn hợp đồng');
  await expect(page.getByTestId('tro-roll-raw')).toContainText('Tăng');
  const live = page.getByTestId('tro-live-roll');
  await expect(live).toContainText('cuộn hợp đồng');
  await expect(live).toContainText('+6,0%');
});

test('roll check: nothing detected says rates are little affected', async ({ page }) => {
  const body = outlookBody();
  (body.outlook as Record<string, unknown>).rollCheck = {
    method: 'EXPIRY_WINDOW_OUTLIER', windowBars: 4, zThreshold: 3, rollsInRange: 120, outliers: 80,
    outliersInWindows: 34, windowShare: 0.43, concentration: 1.0, applied: false, gaps: [],
    adjustedLabel: null, adjustedBaseRates: null,
  };
  await open(page, (route) => route.fulfill({ json: body }));
  await expect(page.getByTestId('tro-roll')).toContainText('Không thấy khoảng nhảy bất thường');
});

test('low sample shows a visible warning', async ({ page }) => {
  await open(page, (route) => route.fulfill({ json: outlookBody({ lowSample: true }) }));
  const warn = page.getByTestId('tro-low-sample');
  await expect(warn.first()).toBeVisible();
  await expect(warn.first()).toContainText('ít mẫu (n<30), không đáng tin');
  await expect(page.getByTestId('tro-honesty')).toBeVisible();
});

test('422 shows the friendly empty state with a link to Charts', async ({ page }) => {
  await open(page, (route) =>
    route.fulfill({ status: 422, json: { error: 'INSUFFICIENT_DATA', message: 'Not enough closed candles (3 < 60) for a trend outlook.', reasonCode: 'TOO_FEW_BARS', status: 'INVALID', completeCandleCount: 3 } }),
  );
  const empty = page.getByTestId('tro-empty');
  await expect(empty).toContainText('Chưa đủ nến đã đóng');
  await expect(empty).not.toContainText('Not enough closed candles');
  await expect(empty).toContainText('Chưa đủ dữ liệu đã xác minh');
  await expect(empty).toContainText('hãy nhập dữ liệu ở Biểu đồ');
  await expect(page.getByTestId('tro-gauge')).toHaveCount(0);
  await expect(page.getByTestId('tro-honesty')).toBeVisible();
});

test('server error shows a friendly message with retry that recovers', async ({ page }) => {
  let calls = 0;
  await open(page, (route) => {
    calls += 1;
    return calls === 1 ? route.fulfill({ status: 500, json: { error: 'x' } }) : route.fulfill({ json: outlookBody() });
  });
  const err = page.getByTestId('tro-error');
  await expect(err).toBeVisible();
  await err.getByRole('button', { name: /Thử lại/ }).click();
  await expect(page.getByTestId('tro-gauge')).toBeVisible();
});

test.describe('mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('no horizontal overflow and tap targets >= 40px', async ({ page }) => {
    await open(page, (route) => route.fulfill({ json: outlookBody({ lowSample: true }) }));
    await expect(page.getByTestId('tro-chart').locator('canvas').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const name of ['Sau 5 nến', 'Sau 20 nến', 'Theo ATR']) {
      const box = await page.getByRole('button', { name }).first().boundingBox();
      expect(box && box.height).toBeGreaterThanOrEqual(39.5);
    }
    await page.getByTestId('trend-outlook').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/trend-outlook-390.png', fullPage: false });
  });
});
