import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import fs from 'node:fs';

/**
 * QA pass for the trend board, data health section and data-flag popover: widths 360/390/768/1440, dark / light /
 * high contrast, no horizontal scroll, tap targets, axe, Vietnamese reasons. API mocked: values are labelled fixtures.
 */
const require_ = createRequire(import.meta.url);
let axeSrc = '';
try { axeSrc = fs.readFileSync(require_.resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* not installed */ }

const IDS = ['PRICE_VS_EMA50', 'PRICE_VS_EMA200', 'EMA20_SLOPE', 'ADX_DI', 'MACD_SIGNAL', 'DONCHIAN_20', 'TSMOM_12M'] as const;
const stats = (h: number, n: number, pctUp: number) => ({ horizon: h, n, pctUp, medianPct: 0.5, p10Pct: -3, p90Pct: 4, lowSample: n < 30 });
const voteRow = (symbol: string, label: 'UP' | 'DOWN', score: number, extra: Record<string, unknown> = {}) => ({
  symbol, exchange: 'TEST', name: `${symbol} (thử)`, timeframe: 'D1', hasData: true, reason: null, reasonCode: null, status: 'HISTORICAL',
  sourceQuality: null, source: 'Dữ liệu kiểm thử', rollUnadjusted: false, completeCandleCount: 800, lastClose: 100, lastTimestamp: '2025-10-27T00:00:00.000Z',
  vote: { rules: IDS.map((id) => ({ id, direction: label === 'UP' ? 'up' : 'down', value: 0.1 })), ups: label === 'UP' ? 7 : 0, downs: label === 'DOWN' ? 7 : 0, flats: 0, availableRules: 7, score, label, strength: 'strong' },
  baseRates: { bucket: label, conditional: { h5: stats(5, 400, 50), h20: stats(20, 400, 66) }, unconditional: { h5: stats(5, 900, 50), h20: stats(20, 900, 57) }, overlappingWindows: true, inSampleOnly: true },
  edgeH5: 0, edgeH20: 9, band20: { low: 92, high: 108 }, swingHigh: 110, swingLow: 90, ...extra,
});
const noData = (symbol: string, reason: string, reasonCode: string) => ({
  symbol, exchange: 'TEST', name: `${symbol} (thử)`, timeframe: 'D1', hasData: false, reason, reasonCode, status: 'UNAVAILABLE', sourceQuality: null, source: null,
  rollUnadjusted: false, completeCandleCount: 0, lastClose: null, lastTimestamp: null, vote: null, baseRates: null, edgeH5: null, edgeH20: null, band20: null, swingHigh: null, swingLow: null,
});
const BOARD = {
  timeframe: 'D1', asOf: '2025-10-27T10:00:00.000Z', stale: false,
  rows: [
    voteRow('GC', 'UP', 6, { sourceQuality: 'UNOFFICIAL', rollUnadjusted: true }), voteRow('CL', 'DOWN', -6),
    noData('HO', 'No candles provided.', 'NO_CANDLES'),
    noData('ZW', 'Not enough closed candles (12 < 60) for a trend outlook.', 'TOO_FEW_BARS'),
    noData('KC', 'DATA_UNAVAILABLE - boom', 'LOAD_FAILED'),
  ],
};
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW - ms).toISOString();
const prov = (providerId: string, name: string, over: Record<string, unknown>) => ({
  providerId, name, exchanges: ['TEST'], connectionState: 'CONNECTED', dataStatus: 'CURRENT', credentialsConfigured: true, supportsRealtime: false,
  supportsHistorical: true, lastCheckedAt: iso(0), lastSuccessfulSyncAt: null, message: 'ok', lastAutoSyncAt: null, nextAutoSyncAt: null, lastResult: null, ...over,
});
const PROVIDERS = [
  prov('EIA_ENERGY', 'EIA Energy (thử)', { lastSuccessfulSyncAt: iso(300_000), lastResult: { status: 'SUCCESS', message: 'Synced fixture rows', at: iso(300_000) } }),
  prov('TWELVE_DATA', 'Twelve Data (thử)', { connectionState: 'ERROR', lastError: 'Something odd happened upstream-ish', lastResult: { status: 'FAILED', message: 'Totally unknown english failure', at: iso(60_000) } }),
  prov('ALPHA_VANTAGE', 'Alpha Vantage (thử)', { connectionState: 'UNCONFIGURED', credentialsConfigured: false, message: 'ALPHAVANTAGE_API_KEY not set in server Secrets.' }),
];
const REPORT = {
  generatedAt: iso(0), overallQualityScore: 50, overallStatus: 'DELAYED',
  statusBreakdown: { current: 0, delayed: 1, historical: 0, stale: 0, unavailable: 0, invalid: 0 },
  providerSummary: { total: 3, connected: 1, configured: 2, degradedOrError: 1, lastSuccessfulUpdate: null },
  coverageSummary: { totalCommodities: 0, withPriceQuote: 0, withDailyHistory: 0, with5YHistory: 0, with10YHistory: 0, withCotHistory: 0, totalMissingGaps: 0, totalStaleSeries: 0 },
  commodities: [], exchangeAdapters: [], fundamentalDomains: [], engineReadiness: [],
};
const QUOTES = {
  quotes: ['CL', 'GC'].map((symbol) => ({
    symbol, exchange: 'TEST', contractMonth: null, price: 100, bid: null, ask: null, volume: null, openInterest: null, currency: 'USD', unit: '',
    source: 'e2e-fixture', timestamp: iso(0), retrievedAt: iso(0), status: 'DELAYED', delayMinutes: 15, sourceQuality: 'UNOFFICIAL', consistencyFlag: 'ROLL_MISMATCH',
  })),
};

type Mode = 'dark' | 'light' | 'high';
async function prep(page: Page, mode: Mode, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript(([m]) => {
    try {
      localStorage.setItem('ctap.onboardingDone', '1');
      localStorage.setItem('ctap.theme', m === 'light' ? 'light' : 'dark');
      localStorage.setItem('ctap.contrast', m === 'high' ? 'high' : 'normal');
    } catch { /* ignore */ }
  }, [mode] as const);
  await page.route('**/api/analysis/trend-board**', (r) => r.fulfill({ json: BOARD }));
  await page.route('**/api/providers/health', (r) => r.fulfill({ json: { retrievedAt: iso(0), overallStatus: 'DELAYED', providers: PROVIDERS } }));
  await page.route('**/api/data/health-report', (r) => r.fulfill({ json: REPORT }));
  await page.route('**/api/market/datasets', (r) => r.fulfill({ json: { datasets: [] } }));
  await page.route('**/api/market/quotes', (r) => r.fulfill({ json: QUOTES }));
}

const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function axe(page: Page, label: string) {
  if (!axeSrc) return [];
  if (!(await page.evaluate(() => !!(window as unknown as { axe?: unknown }).axe))) await page.addScriptTag({ content: axeSrc });
  await frames(page);
  const bad = await page.evaluate(async () => {
    const r = await (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.impact} ${v.id} x${v.nodes.length} ${v.nodes[0].target.join(' ').slice(0, 100)}`);
  });
  return bad.map((b) => `${label}: ${b}`);
}

const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Visible buttons / summaries / role=button inside `scope` that are shorter than 40px. */
const smallTargets = (page: Page, scope: string) =>
  page.evaluate((sel) => {
    const touch = window.innerWidth < 1024; // inline badge triggers are only enlarged on touch-sized layouts
    const root = document.querySelector(sel);
    if (!root) return ['missing scope'];
    return [...root.querySelectorAll('button, summary, [role="button"], a[href]')]
      .filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'; })
      .filter((el) => el.getBoundingClientRect().height < 39.5 && (touch || el.getAttribute('role') !== 'button'))
      .map((el) => `${el.tagName} "${(el.textContent ?? '').trim().slice(0, 30)}" h=${Math.round(el.getBoundingClientRect().height)}`);
  }, scope);

for (const mode of ['dark', 'light', 'high'] as const) {
  for (const width of [360, 390, 768, 1440]) {
    test(`trend board: no h-scroll, 40px targets, axe, Vietnamese reasons (${mode}, ${width}px)`, async ({ page }) => {
      test.setTimeout(120_000);
      await prep(page, mode, width);
      await page.goto('/bang-xu-huong');
      await expect(page.getByTestId('trend-board')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('tbd-nodata')).toBeVisible();
      const reasons = await page.getByTestId('tbd-reason').allTextContents();
      expect(reasons.join('|')).not.toMatch(/candles|DATA_UNAVAILABLE|provided/i);
      expect(reasons).toHaveLength(3);
      await page.getByTestId('tbd-row-GC').getByRole('button').first().click();
      await expect(page.getByTestId('tbd-explain-GC')).toBeVisible();
      expect(await noHScroll(page), 'horizontal scroll').toBe(true);
      expect(await smallTargets(page, '[data-testid=trend-board]'), 'targets < 40px').toEqual([]);
      const bad = await axe(page, `board ${mode}/${width}`);
      expect(bad, bad.join('\n')).toEqual([]);
    });

    test(`data health: no h-scroll, 40px targets, axe, no raw English (${mode}, ${width}px)`, async ({ page }) => {
      test.setTimeout(120_000);
      await prep(page, mode, width);
      await page.goto('/suc-khoe-du-lieu');
      const sec = page.getByTestId('dh2-section');
      await expect(sec.getByRole('heading', { name: 'Tình trạng nguồn dữ liệu' })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('dh2-msg-TWELVE_DATA')).not.toContainText(/unknown|failure|odd/i);
      await expect(page.getByTestId('dh2-msg-EIA_ENERGY')).not.toContainText(/Synced/);
      await expect(page.getByTestId('dh2-card-TWELVE_DATA').locator('details')).toContainText('Xem giải thích');
      expect(await noHScroll(page), 'horizontal scroll').toBe(true);
      expect(await smallTargets(page, '[data-testid=dh2-section]'), 'targets < 40px').toEqual([]);
      const bad = await axe(page, `health ${mode}/${width}`);
      expect(bad, bad.join('\n')).toEqual([]);
    });

    test(`data-flag popover: open, in viewport, focus, axe (${mode}, ${width}px)`, async ({ page }) => {
      test.setTimeout(120_000);
      await prep(page, mode, width);
      await page.goto('/bang-xu-huong');
      await expect(page.getByTestId('trend-board')).toBeVisible({ timeout: 20_000 });
      const trigger = page.getByTestId('tbd-row-GC').getByTestId('data-flag-trigger').first();
      await expect(trigger).toBeVisible({ timeout: 20_000 });
      const box = await trigger.boundingBox();
      expect(box!.height, 'trigger height').toBeGreaterThanOrEqual(width < 1024 ? 39.5 : 0);
      await trigger.focus();
      await page.keyboard.press('Enter');
      const pop = page.getByTestId('data-flag-popover');
      await expect(pop).toBeVisible();
      const pb = await pop.boundingBox();
      expect(pb!.x).toBeGreaterThanOrEqual(0);
      expect(pb!.x + pb!.width).toBeLessThanOrEqual(width + 1);
      expect(await noHScroll(page), 'horizontal scroll').toBe(true);
      expect(await smallTargets(page, '[data-testid=data-flag-popover]'), 'targets < 40px').toEqual([]);
      const bad = await axe(page, `popover ${mode}/${width}`);
      expect(bad, bad.join('\n')).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(pop).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  }
}

test('trend board: keyboard focus order is visible and reduced motion disables transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prep(page, 'dark', 390);
  await page.goto('/bang-xu-huong');
  await expect(page.getByTestId('trend-board')).toBeVisible({ timeout: 20_000 });
  const first = page.getByTestId('tbd-filter-all');
  await first.focus();
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const cs = getComputedStyle(el);
      return { id: el.getAttribute('data-testid') ?? el.tagName, outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, tr: cs.transitionDuration };
    });
    seen.push(info.id);
    expect(info.outline, `visible focus on ${info.id}`).toBe(true);
  }
  expect(seen.slice(0, 3)).toEqual(['tbd-filter-UP', 'tbd-filter-DOWN', 'tbd-filter-SIDEWAYS']);
  const dur = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=tbd-row-GC] svg')!).transitionDuration);
  expect(parseFloat(dur)).toBeLessThan(0.01);
});
