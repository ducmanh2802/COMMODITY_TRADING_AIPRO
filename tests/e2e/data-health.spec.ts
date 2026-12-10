import { test, expect, type Page } from '@playwright/test';

/** Data source status page. API mocked with page.route; names/values are test fixtures, not market data. */
const ONBOARDING_KEY = 'ctap.onboardingDone';
const NOW = Date.now();
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

const prov = (providerId: string, name: string, over: Record<string, unknown>) => ({
  providerId, name, exchanges: ['TEST'], connectionState: 'CONNECTED', dataStatus: 'CURRENT', credentialsConfigured: true,
  supportsRealtime: false, supportsHistorical: true, lastCheckedAt: iso(0), lastSuccessfulSyncAt: null, message: 'ok',
  lastAutoSyncAt: null, nextAutoSyncAt: null, lastResult: null, ...over,
});

const PROVIDERS = [
  prov('EIA_ENERGY', 'EIA Energy (thử)', {
    lastSuccessfulSyncAt: iso(5 * 60_000), lastAutoSyncAt: iso(5 * 60_000), nextAutoSyncAt: new Date(NOW + 3 * 3_600_000).toISOString(),
    lastResult: { status: 'SUCCESS', message: 'Synced fixture rows', at: iso(5 * 60_000) },
  }),
  prov('TWELVE_DATA', 'Twelve Data (thử)', {
    connectionState: 'ERROR', lastError: 'This symbol is available starting with the Grow or Venture plan. Consider upgrading now',
    lastResult: { status: 'FAILED', message: 'This symbol is available starting with the Grow or Venture plan. Consider upgrading now', at: iso(60_000) },
  }),
  prov('ALPHA_VANTAGE', 'Alpha Vantage (thử)', { connectionState: 'UNCONFIGURED', credentialsConfigured: false, message: 'ALPHAVANTAGE_API_KEY not set in server Secrets.' }),
  prov('FMP_COMMODITIES', 'FMP (thử)', {
    nextAutoSyncAt: new Date(NOW + 2 * 3_600_000).toISOString(),
    lastResult: { status: 'SKIPPED_QUOTA', message: 'Daily cap of 24 auto-runs reached (free quota guard).', at: iso(120_000) },
  }),
  prov('USDA_QUICKSTATS', 'USDA (thử)', { connectionState: 'ERROR', lastError: 'FAS upstream returned HTTP 500' }),
];

const row = (symbol: string, quoteSource: string, quoteTimestamp: string | null, dailyBars: number, monthlyBars: number) => ({
  instrumentId: symbol, symbol, productName: symbol, vietnameseName: `${symbol} (thử)`, exchange: 'ICE', category: 'ENERGY', isMvxListed: false,
  quotationUnit: 'x', quoteStatus: 'DELAYED', quotePrice: null, quoteSource, quoteTimestamp, dailyBars, weeklyBars: 0, monthlyBars,
  earliestDate: null, latestDate: null, spanYears: 0, coverage1Y: 0, coverage3Y: 0, coverage5Y: 0, coverage10Y: 0, missingGapCount: 0,
  duplicateCount: 0, invalidOhlcCount: 0, historicalFreshness: 'CURRENT', individualContracts: [], continuousAdjustments: [], vendorProxyCount: 0,
  rollNotice: null, cotStatus: 'NOT_REPORTED', cotWeeks: 0, cotLastReportDate: null, fundamentalCount: 0, dataQualityScore: 50,
  qualityBreakdown: { priceAndHistory: 0, fundamental: 0, cot: 0 }, missingItems: [],
});

const REPORT = {
  generatedAt: iso(0), overallQualityScore: 50, overallStatus: 'DELAYED',
  statusBreakdown: { current: 0, delayed: 3, historical: 0, stale: 0, unavailable: 0, invalid: 0 },
  providerSummary: { total: 5, connected: 1, configured: 4, degradedOrError: 2, lastSuccessfulUpdate: null },
  coverageSummary: { totalCommodities: 3, withPriceQuote: 0, withDailyHistory: 0, with5YHistory: 0, with10YHistory: 0, withCotHistory: 0, totalMissingGaps: 0, totalStaleSeries: 0 },
  commodities: [
    row('GC', 'YAHOO_UNOFFICIAL:GC=F', iso(10 * 60_000), 100, 5),
    row('RC', 'FRED_MACRO:PCOFFOTM', iso(40 * 86_400_000), 0, 60),
    row('CL', 'EIA_ENERGY:RWTC', iso(3 * 3_600_000), 200, 10),
  ],
  exchangeAdapters: [], fundamentalDomains: [], engineReadiness: [],
};

async function mock(page: Page, providers: unknown[] = PROVIDERS) {
  await page.addInitScript((k) => { try { localStorage.setItem(k, '1'); } catch { /* ignore */ } }, ONBOARDING_KEY);
  await page.route('**/api/providers/health', (r) => r.fulfill({ json: { retrievedAt: iso(0), overallStatus: 'DELAYED', providers } }));
  await page.route('**/api/data/health-report', (r) => r.fulfill({ json: REPORT }));
  await page.route('**/api/market/datasets', (r) => r.fulfill({ json: { datasets: [
    { symbol: 'CL', exchange: 'NYMEX', timeframe: 'D1', barCount: 42, earliestTimestamp: iso(1e9), latestTimestamp: iso(1e6), importedAt: iso(0), source: 'EIA_ENERGY:RWTC', status: 'HISTORICAL', warnings: [] },
  ] } }));
}

test('all four states render with plain-Vietnamese messages', async ({ page }) => {
  await mock(page);
  await page.goto('/suc-khoe-du-lieu');
  const sec = page.getByTestId('dh2-section');
  await expect(sec.getByRole('heading', { name: 'Tình trạng nguồn dữ liệu' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('dh2-status-EIA_ENERGY')).toHaveText('Đang chạy');
  await expect(page.getByTestId('dh2-status-TWELVE_DATA')).toHaveText('Lỗi');
  await expect(page.getByTestId('dh2-status-ALPHA_VANTAGE')).toHaveText('Chưa cấu hình');
  await expect(page.getByTestId('dh2-status-FMP_COMMODITIES')).toHaveText('Tạm nghỉ do giới hạn');
  await expect(page.getByTestId('dh2-msg-TWELVE_DATA')).toContainText('Gói miễn phí của Twelve Data không gồm mã này');
  await expect(page.getByTestId('dh2-msg-ALPHA_VANTAGE')).toContainText('Chưa có khóa');
  await expect(page.getByTestId('dh2-msg-USDA_QUICKSTATS')).toContainText('lỗi 5xx');
  await expect(page.getByTestId('dh2-msg-FMP_COMMODITIES')).toContainText('24 lần');
  const eia = page.getByTestId('dh2-card-EIA_ENERGY');
  await expect(eia).toContainText('5 phút trước');
  await expect(eia).toContainText('sau 3 giờ');
  await expect(eia).toContainText('giờ VN');
  await expect(eia).toContainText('Nến đã lưu: 42');
});

test('summary strip: working count, newest price, limited instruments', async ({ page }) => {
  await mock(page);
  await page.goto('/suc-khoe-du-lieu');
  await expect(page.getByTestId('dh2-working')).toHaveText('1/4', { timeout: 20_000 });
  await expect(page.getByTestId('dh2-optional')).toContainText('Nguồn tùy chọn (trả phí)');
  await expect(page.getByTestId('dh2-newest')).toContainText('10 phút trước');
  await expect(page.getByTestId('dh2-limited')).toContainText('Yahoo): GC');
  await expect(page.getByTestId('dh2-limited')).toContainText('bình quân tháng: RC');
});

test('guide opens, raw message hidden behind Xem giải thích, Sync button kept', async ({ page }) => {
  await mock(page);
  await page.goto('/suc-khoe-du-lieu');
  const guide = page.getByTestId('dh2-guide');
  await expect(guide).toBeVisible({ timeout: 20_000 });
  await guide.locator('summary').click();
  await expect(guide).toContainText('Thứ tự khuyến nghị');
  await expect(guide).toContainText('docs/DATA_SOURCES.md');
  const card = page.getByTestId('dh2-card-TWELVE_DATA');
  await expect(card.locator('details')).toContainText('Xem giải thích');
  await expect(page.getByRole('button', { name: /Cập nhật giá/ })).toBeVisible();
});

test('empty provider list shows a friendly notice', async ({ page }) => {
  await mock(page, []);
  await page.goto('/suc-khoe-du-lieu');
  await expect(page.getByTestId('dh2-section')).toContainText('Chưa nhận được thông tin nguồn nào', { timeout: 20_000 });
});

test.describe('mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test('cards fit, no horizontal overflow, tap targets >= 40px', async ({ page }) => {
    await mock(page);
    await page.goto('/suc-khoe-du-lieu');
    await expect(page.getByTestId('dh2-card-TWELVE_DATA')).toBeVisible({ timeout: 20_000 });
    const box = await page.getByTestId('dh2-card-TWELVE_DATA').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);
    const sum = await page.getByTestId('dh2-card-TWELVE_DATA').locator('summary').boundingBox();
    expect(sum!.height).toBeGreaterThanOrEqual(39.5);
    const g = await page.getByTestId('dh2-guide').locator('summary').boundingBox();
    expect(g!.height).toBeGreaterThanOrEqual(39.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});
