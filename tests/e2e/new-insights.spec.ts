import { test, expect, type Page } from '@playwright/test';

// Trend filter (MarketWatch), TradePerformanceChart (Analysis > performance) and scanner InsightBox.
// External data is mocked with page.route so results are deterministic and offline.

const ONBOARDING_KEY = 'ctap.onboardingDone';
const PAPER_KEY = 'paperTrading.v2';

async function seed(page: Page, extra: Record<string, string> = {}) {
  await page.addInitScript(
    ({ onboarding, entries }) => {
      try {
        window.localStorage.setItem(onboarding, '1');
        for (const [k, v] of Object.entries(entries)) window.localStorage.setItem(k, v);
      } catch {
        /* ignore */
      }
    },
    { onboarding: ONBOARDING_KEY, entries: extra }
  );
}

function paperState(pnls: number[]) {
  const base = Date.UTC(2026, 0, 5, 12, 0, 0);
  return JSON.stringify({
    sessions: [
      {
        id: 'ses_ni',
        name: 'e2e',
        startingCapitalVnd: 200_000_000,
        balanceVnd: 200_000_000 + pnls.reduce((a, b) => a + b, 0),
        settings: { marginPct: 10, feePerContractUsd: 2.5, slippageTicks: 1, marginCallPct: 100, stopOutPct: 50 },
        status: 'active',
        createdAtMs: base - 86_400_000,
        closedAtMs: null,
        finalEquityVnd: null,
      },
    ],
    positions: [],
    trades: pnls.map((pnlVnd, i) => ({
      id: `t${i}`,
      sessionId: 'ses_ni',
      instrumentId: 'NYMEX:CL',
      side: 'LONG',
      contracts: 1,
      entryPrice: 70,
      exitPrice: 71,
      stopLoss: 69,
      takeProfit: null,
      closeReason: 'MANUAL',
      grossPnlUsd: pnlVnd / 25_000,
      feesVnd: 0,
      pnlUsd: pnlVnd / 25_000,
      pnlVnd,
      rMultiple: null,
      fxRate: 25_000,
      journal: '',
      researchNoteId: '',
      openedAtMs: base + i * 86_400_000 - 60_000,
      closedAtMs: base + i * 86_400_000,
    })),
  });
}

test('trend filter changes the visible MarketWatch rows', async ({ page }) => {
  await seed(page);
  const res = await page.request.get('/api/instruments');
  const { instruments } = (await res.json()) as { instruments: { id: string; exchangeSymbol: string; enabled: boolean }[] };
  const [a, b] = instruments.filter((i) => i.enabled);
  const sc = (i: { id: string; exchangeSymbol: string }, level: string) => ({
    instrumentId: i.id,
    exchangeSymbol: i.exchangeSymbol,
    price: null,
    dimensions: [{ id: 'trend', status: 'OK', level, label: { vi: 'Xu hướng', en: 'Trend' } }],
  });
  await page.route('**/api/scorecard', (route) => route.fulfill({ json: { scorecards: [sc(a, 'STRONG_UP'), sc(b, 'DOWN')] } }));
  await page.route('**/api/cycle/overview', (route) => route.fulfill({ json: { commodities: [] } }));

  await page.goto('/bang-gia');
  const rows = page.locator('tbody tr');
  const upBtn = page.locator('[data-trend-filter="up"]');
  await expect(upBtn).toContainText('(1)');
  const all = await rows.count();
  expect(all).toBeGreaterThan(2);

  await upBtn.click();
  await expect(upBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('[data-trend-direction="up"]').first()).toBeVisible();

  await page.locator('[data-trend-filter="down"]').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('[data-trend-direction="down"]').first()).toBeVisible();

  // Clicking the active option toggles back to all.
  await page.locator('[data-trend-filter="down"]').click();
  await expect(rows).toHaveCount(all);
});

test('TradePerformanceChart shows empty state without trades', async ({ page }) => {
  await seed(page);
  await page.goto('/phan-tich');
  await page.getByRole('tab', { name: /Hiệu suất giao dịch/ }).first().click();
  await expect(page.getByText('Chưa có lệnh đã đóng để vẽ biểu đồ hiệu suất')).toBeVisible();
  await expect(page.getByTestId('trade-perf-equity-chart')).toHaveCount(0);
});

test('TradePerformanceChart renders charts with seeded paper trades', async ({ page }) => {
  await seed(page, { [PAPER_KEY]: paperState([5_000_000, -2_000_000, 3_000_000, -4_000_000]) });
  await page.goto('/phan-tich');
  await page.getByRole('tab', { name: /Hiệu suất giao dịch/ }).first().click();
  await expect(page.getByTestId('trade-perf-equity-chart')).toBeVisible();
  await expect(page.getByTestId('trade-perf-pnl-chart')).toBeVisible();
  await expect(page.getByText('Chưa có lệnh đã đóng để vẽ biểu đồ hiệu suất')).toHaveCount(0);
  await expect(page.locator('main').first()).not.toContainText(/\bNaN\b|\bInfinity\b|\bundefined\b/);
});

test('scanner shows the insight box after a mocked scan', async ({ page }) => {
  await seed(page);
  await page.route('**/api/scanner/scan', (route) =>
    route.fulfill({
      json: {
        scannedAt: new Date().toISOString(),
        tradingStyle: 'SWING',
        timeframe: 'D1',
        opportunities: [],
        unavailableInstruments: [],
      },
    })
  );
  await page.goto('/quet-tin-hieu');
  await expect(page.getByTestId('scan-insight')).toHaveCount(0);
  await page.getByRole('button', { name: 'Quét thị trường' }).click();
  await expect(page.getByTestId('scan-insight')).toBeVisible();
});
