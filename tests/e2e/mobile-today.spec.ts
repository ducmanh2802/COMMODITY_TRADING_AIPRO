import { test, expect, type Page } from '@playwright/test';
import { overflowOffenders as offenders } from './helpers/overflow';

async function load(page: Page) {
  await page.addInitScript(() => {
    try { window.localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ }
  });
  await page.goto('/');
  await expect(page.locator('main').first()).toBeVisible();
  await expect(page.getByTestId('today-continue')).toBeVisible();
  await page.waitForTimeout(800);
}

for (const width of [390, 1280]) {
  test(`Today: nothing extends past the right edge at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    expect(await offenders(page)).toEqual([]);
    // open every (i) popover: the expanded text must also stay inside the viewport
    await page.evaluate(() => document.querySelectorAll('main details').forEach((d) => { (d as HTMLDetailsElement).open = true; }));
    expect(await offenders(page)).toEqual([]);
  });
}
