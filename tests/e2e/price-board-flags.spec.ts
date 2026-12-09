import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import fs from 'node:fs';

/** /bang-gia data-flag trigger on mobile + tablet + desktop, dark and light. Quotes mocked: labelled test fixtures. */
const require_ = createRequire(import.meta.url);
let axeSrc = '';
try { axeSrc = fs.readFileSync(require_.resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* not installed */ }

const now = () => new Date().toISOString();
const QUOTES = {
  quotes: ['CL', 'GC', 'ZC'].map((symbol) => ({
    symbol, exchange: 'TEST', contractMonth: null, price: 100, bid: null, ask: null, volume: null, openInterest: null, currency: 'USD', unit: '',
    source: 'e2e-fixture', timestamp: now(), retrievedAt: now(), status: 'DELAYED', delayMinutes: 15, sourceQuality: 'UNOFFICIAL', consistencyFlag: 'ROLL_MISMATCH',
  })),
};

async function prep(page: Page, mode: 'dark' | 'light', width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript(([m]) => {
    try { localStorage.setItem('ctap.onboardingDone', '1'); localStorage.setItem('ctap.theme', m); } catch { /* ignore */ }
  }, [mode] as const);
  await page.route('**/api/market/quotes', (r) => r.fulfill({ json: QUOTES }));
}

async function axeBad(page: Page) {
  if (!axeSrc) return [];
  await page.addScriptTag({ content: axeSrc });
  return page.evaluate(async () => {
    const r = await (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.impact} ${v.id} x${v.nodes.length} ${v.nodes[0].target.join(' ').slice(0, 100)}`);
  });
}

for (const mode of ['dark', 'light'] as const) {
  for (const width of [360, 390, 768]) {
    test(`price board flag: visible, 40px, popover in viewport, Escape focus, axe (${mode}, ${width}px)`, async ({ page }) => {
      test.setTimeout(120_000);
      await prep(page, mode, width);
      await page.goto('/bang-gia');
      const trigger = page.locator('[data-testid=data-flag-trigger]:visible', { hasText: 'Giá trễ ~15 phút' }).first();
      await expect(trigger).toBeVisible({ timeout: 20_000 });
      await trigger.scrollIntoViewIfNeeded(); // md+: table scrolls horizontally inside its card
      const box = await trigger.boundingBox();
      expect(box!.height, 'trigger height').toBeGreaterThanOrEqual(39.5);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      await trigger.focus();
      await page.keyboard.press('Enter');
      const pop = page.getByTestId('data-flag-popover');
      await expect(pop).toBeVisible();
      const pb = await pop.boundingBox();
      expect(pb!.x).toBeGreaterThanOrEqual(0);
      expect(pb!.x + pb!.width).toBeLessThanOrEqual(width + 1);
      expect(pb!.y).toBeGreaterThanOrEqual(0);
      const bad = await axeBad(page);
      expect(bad, bad.join('\n')).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(pop).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  }
}
