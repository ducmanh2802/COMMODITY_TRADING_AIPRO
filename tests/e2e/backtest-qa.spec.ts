import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import fs from 'node:fs';

/**
 * QA pass for the Backtest view (TREND_VOTE option) and Strategy Lab out-of-sample comparison: widths 360/390/768/1440,
 * dark / light / high contrast, no horizontal scroll, tap targets, axe, Vietnamese text. API mocked: values are labelled fixtures.
 */
const require_ = createRequire(import.meta.url);
let axeSrc = '';
try { axeSrc = fs.readFileSync(require_.resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* not installed */ }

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
const WF = {
  valid: true, mode: 'ROLLING', isOosRatio: 3, isBars: 500, oosBars: 250, combosPerFold: 3, barsUsed: 1250, barsCapped: false,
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
  await page.route('**/api/backtest/walk-forward', (r) => r.fulfill({ json: WF }));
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

/** Visible buttons / summaries / selects / inputs inside `scope` shorter than 40px. */
const smallTargets = (page: Page, scope: string) =>
  page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return ['missing scope'];
    return [...root.querySelectorAll('button, summary, select, input:not([type=hidden]):not([type=checkbox]), [role="button"], a[href]')]
      .filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'; })
      .filter((el) => el.getBoundingClientRect().height < 39.5)
      .map((el) => `${el.tagName}#${el.id} "${(el.textContent ?? '').trim().slice(0, 30)}" h=${Math.round(el.getBoundingClientRect().height)}`);
  }, scope);

for (const mode of ['dark', 'light', 'high'] as const) {
  for (const width of [360, 390, 768, 1440]) {
    test(`backtest TREND_VOTE + OOS comparison: layout, targets, axe, Vietnamese (${mode}, ${width}px)`, async ({ page }) => {
      test.setTimeout(150_000);
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      await prep(page, mode, width);
      await page.goto('/backtest');
      const select = page.locator('#bt-strategy');
      await expect(select.locator('option[value="TREND_VOTE"]')).toHaveCount(1, { timeout: 30_000 });
      await select.selectOption('TREND_VOTE');

      const det = page.getByTestId('bt-tvb-explainer');
      await det.locator('summary').click();
      await expect(det).toHaveJSProperty('open', true);
      const explainer = await det.innerText();
      expect(explainer).toMatch(/ngoài mẫu/);
      expect(explainer).not.toMatch(BAD_TEXT);

      await page.getByRole('button', { name: /walk-forward/i }).first().click();
      const bench = page.getByTestId('wf-benchmarks');
      await expect(bench).toBeVisible({ timeout: 30_000 });
      await bench.scrollIntoViewIfNeeded();
      for (const [k, re] of [['strategy', /-0[.,]30%/], ['hold', /7[.,]50%/], ['tsmom', /2[.,]10%/]] as const) {
        const row = page.getByTestId(`wf-bench-${k}`);
        await expect(row).toBeVisible();
        await expect(row).toContainText(re);
        const b = await row.boundingBox();
        expect(b!.x, `${k} row left`).toBeGreaterThanOrEqual(-1);
        expect(b!.x + b!.width, `${k} row right`).toBeLessThanOrEqual(width + 1);
      }
      const text = await bench.innerText();
      expect(text).not.toMatch(BAD_TEXT);
      expect(text).not.toMatch(/\b(walk-forward failed|error|invalid)\b/i);

      expect(await noHScroll(page), 'horizontal scroll').toBe(true);
      expect(await smallTargets(page, 'main'), 'targets < 40px').toEqual([]);
      const bad = await axe(page, `backtest ${mode}/${width}`);
      expect(bad, bad.join('\n')).toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}
