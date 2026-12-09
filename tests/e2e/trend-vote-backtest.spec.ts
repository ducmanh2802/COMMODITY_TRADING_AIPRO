import { test, expect, type Page } from '@playwright/test';

/** TREND_VOTE backtest option: label, explainer and the out-of-sample benchmark table (walk-forward API mocked). */
const ONBOARDING_KEY = 'ctap.onboardingDone';
const BAD_TEXT = /\bNaN\b|\bInfinity\b|\bundefined\b|\[object Object\]|\btvb\./;
const fold = (n: number, isRet: number, oosRet: number) => ({
  fold: n,
  isRange: { from: '2020-01-01T00:00:00Z', to: '2021-12-31T00:00:00Z', bars: 500 },
  oosRange: { from: '2022-01-03T00:00:00Z', to: '2022-12-30T00:00:00Z', bars: 250 },
  combosTested: 3,
  bestParams: { threshold: 3 },
  inSample: { netProfit: isRet * 100, returnPct: isRet, tradeCount: 8, winRatePct: 50, profitFactor: 1.2, maxDrawdownPct: 5, expectancy: 10 },
  outOfSample: { netProfit: oosRet * 100, returnPct: oosRet, tradeCount: 3, winRatePct: 33, profitFactor: 0.9, maxDrawdownPct: 4, expectancy: -2 },
});

async function open(page: Page) {
  await page.addInitScript((k) => {
    try { window.localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, ONBOARDING_KEY);
  await page.goto('/backtest');
  await expect(page.locator('main').first()).toBeVisible();
}

test('TREND_VOTE: option, explainer and out-of-sample comparison table', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route('**/api/backtest/walk-forward', (route) =>
    route.fulfill({
      json: {
        valid: true,
        mode: 'ROLLING',
        isOosRatio: 3,
        isBars: 500,
        oosBars: 250,
        combosPerFold: 3,
        barsUsed: 1250,
        barsCapped: false,
        folds: [fold(1, 4.2, -1.1), fold(2, 3.1, 0.8)],
        stitchedOosEquity: [
          { timestamp: '2022-01-03T00:00:00Z', equity: 10000 },
          { timestamp: '2022-12-30T00:00:00Z', equity: 9970 },
        ],
        stitchedOos: { netProfit: -30, returnPct: -0.3, maxDrawdownPct: 3.2, tradeCount: 6 },
        benchmarks: {
          buyAndHold: { returnPct: 7.5, maxDrawdownPct: 12.4, tradeCount: 2 },
          tsmom12m: { returnPct: 2.1, maxDrawdownPct: 6.7, tradeCount: 3 },
        },
        overfit: { level: 'HIGH', isReturnPctPerOosWindow: 1.5, oosReturnPct: -0.15, efficiency: null, oosProfitableFolds: 1, folds: 2, oosTradeCount: 6 },
        disclaimer: 'x',
      },
    })
  );
  await open(page);
  const select = page.locator('#bt-strategy');
  const opt = select.locator('option[value="TREND_VOTE"]');
  await expect(opt).toHaveCount(1, { timeout: 30_000 });
  expect((await opt.innerText()).trim()).toMatch(/phiếu|vote/i);
  await select.selectOption('TREND_VOTE');

  const det = page.getByTestId('bt-tvb-explainer');
  await det.locator('summary').click();
  await expect(det).toHaveJSProperty('open', true);
  expect(await det.innerText()).toMatch(/ngoài mẫu/);
  expect(await det.innerText()).not.toMatch(BAD_TEXT);

  await page.getByRole('button', { name: /walk-forward/i }).first().click();
  const bench = page.getByTestId('wf-benchmarks');
  await expect(bench).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('wf-bench-strategy')).toContainText(/-0[.,]30%/);
  await expect(page.getByTestId('wf-bench-hold')).toContainText(/7[.,]50%/);
  await expect(page.getByTestId('wf-bench-tsmom')).toContainText(/2[.,]10%/);
  expect(await bench.innerText()).not.toMatch(BAD_TEXT);
  expect(problems).toEqual([]);
});
