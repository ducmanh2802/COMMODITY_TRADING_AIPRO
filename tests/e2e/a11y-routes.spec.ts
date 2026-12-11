import { test, expect, type Page } from '@playwright/test';

// D8: deterministic a11y regression checks on the main routes (desktop 1280 + mobile 390).
const ROUTES = ['/', '/hoc-vien', '/bieu-do', '/bang-gia', '/kham-pha', '/giao-dich-thu', '/the-gioi', '/thi-truong'];
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];

async function open(page: Page, route: string) {
  await page.addInitScript(() => { try { localStorage.setItem('ctap.onboardingDone', '1'); } catch { /* ignore */ } });
  await page.goto(route);
  await expect(page.locator('main').first()).toBeVisible();
  await expect.poll(async () => ((await page.locator('main').first().innerText()) ?? '').trim().length).toBeGreaterThan(20);
  await page.waitForTimeout(800);
}

for (const vp of VIEWPORTS) {
  for (const route of ROUTES) {
    test(`a11y structure ${route} @${vp.width}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page, route);

      const report = await page.evaluate(() => {
        const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
        const name = (e: Element) => {
          const el = e as HTMLElement;
          const lb = el.getAttribute('aria-labelledby');
          const byId = lb ? lb.split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ') : '';
          const labels = (el as HTMLInputElement).labels ? [...(el as HTMLInputElement).labels!].map((l) => l.textContent).join(' ') : '';
          return (el.getAttribute('aria-label') || byId || labels || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || (el.querySelector('img[alt]') as HTMLImageElement | null)?.alt || (el.querySelector('svg title')?.textContent ?? '')).trim();
        };
        const unnamed = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=link]')]
          .filter(vis).filter((e) => !name(e)).map((e) => e.outerHTML.slice(0, 120));
        const noAlt = [...document.querySelectorAll('img:not([alt])')].map((e) => e.outerHTML.slice(0, 100));
        const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
        const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
        const h1 = [...document.querySelectorAll('h1')].filter(vis).length;
        const levels = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).map((h) => Number(h.tagName[1]));
        const skips = levels.filter((l, i) => i > 0 && l > levels[i - 1] + 1);
        const mains = document.querySelectorAll('main, [role=main]').length;
        return { unnamed, noAlt, dupIds, h1, skips, mains };
      });
      expect(report.unnamed, 'unlabelled interactive').toEqual([]);
      expect(report.noAlt, 'img without alt').toEqual([]);
      expect(report.dupIds, 'duplicate ids').toEqual([]);
      expect(report.h1, 'exactly one visible h1').toBe(1);
      expect(report.skips, 'heading level skips').toEqual([]);
      expect(report.mains, 'one main landmark').toBe(1);
    });
  }
}

test('keyboard: skip link first, Tab walk has no trap and visible focus', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS[0]);
  await open(page, '/');
  const seen = new Set<string>();
  const noRing: string[] = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const s = getComputedStyle(e);
      const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
      const r = e.getBoundingClientRect();
      return { key: `${e.tagName}|${e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 30)}|${Math.round(r.x)},${Math.round(r.y)}`, ring, body: e === document.body, html: e.outerHTML.slice(0, 80) };
    });
    if (i === 0) {
      expect(info.html, 'first Tab stop is skip link').toMatch(/href="#|skip/i);
      await page.keyboard.press('Enter');
      expect(await page.evaluate(() => !!document.activeElement?.closest('main') || document.activeElement?.id === 'main-content' || !!document.querySelector('main')?.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Tab');
      continue;
    }
    if (info.body) continue;
    seen.add(info.key);
    if (!info.ring) noRing.push(info.html);
  }
  expect(seen.size, 'focus moves across distinct elements (no trap)').toBeGreaterThan(10);
  expect(noRing, 'focused elements without visible ring').toEqual([]);
});

test('dialog: palette closes on Escape and returns focus', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS[0]);
  await open(page, '/');
  const opener = page.getByTestId('palette-open');
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});
