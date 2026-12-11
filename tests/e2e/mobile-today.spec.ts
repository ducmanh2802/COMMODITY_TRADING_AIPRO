import { test, expect, type Page } from '@playwright/test';

async function load(page: Page) {
  await page.addInitScript(() => {
    try { window.localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ }
  });
  await page.goto('/');
  await expect(page.locator('main').first()).toBeVisible();
  await expect(page.getByTestId('today-continue')).toBeVisible();
  await page.waitForTimeout(800);
}

async function offenders(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    document.querySelectorAll('main *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (el.closest('details:not([open])') && !el.matches('summary') && !el.closest('summary')) return;
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      // skip content inside intentional horizontal scrollers
      for (let p = el.parentElement; p && p.tagName !== 'MAIN'; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return;
      }
      if (r.right > vw + 1) {
        out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)} right=${r.right.toFixed(1)} vw=${vw}`);
      }
    });
    return out;
  });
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
