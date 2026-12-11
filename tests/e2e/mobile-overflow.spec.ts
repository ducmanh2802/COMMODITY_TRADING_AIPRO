import { test, expect } from '@playwright/test';
import { MODULE_SLUGS } from '../../src/shared/utils/routes';
import { overflowOffenders, docOverflow } from './helpers/overflow';

const TOP = new Set(['', 'hoc-vien', 'bang-gia', 'bieu-do', 'giao-dich-thu', 'the-gioi']);
const sizes = [
  { w: 390, h: 844, only: null as Set<string> | null },
  { w: 360, h: 740, only: TOP },
];

for (const slug of Object.values(MODULE_SLUGS)) {
  for (const { w, h, only } of sizes) {
    if (only && !only.has(slug)) continue;
    test(`no horizontal overflow /${slug} at ${w}px`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.addInitScript(() => {
        try { window.localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ }
      });
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/' + slug);
      await expect(page.locator('main').first()).toBeVisible();
      await page.waitForTimeout(1500);
      expect(await overflowOffenders(page)).toEqual([]);
      expect(await docOverflow(page)).toBeLessThanOrEqual(1);
      await page.evaluate(() => document.querySelectorAll('main details').forEach((d) => { (d as HTMLDetailsElement).open = true; }));
      expect(await overflowOffenders(page)).toEqual([]);
      expect(await docOverflow(page)).toBeLessThanOrEqual(1);
    });
  }
}
