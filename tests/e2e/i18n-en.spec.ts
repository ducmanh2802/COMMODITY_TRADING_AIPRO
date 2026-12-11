import { test, expect } from '@playwright/test';

// D17: with ui.lang=en, UI chrome (headings, buttons, labels, aria-label/title/placeholder)
// on main routes must contain no Vietnamese text. Lesson content and market data are out of scope.
const ROUTES = ['/', '/tong-quan', '/radar', '/bang-xu-huong', '/giao-dich-thu'];
const VI_CHARS = /[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ]/i;

for (const route of ROUTES) {
  test(`EN chrome has no Vietnamese: ${route}`, async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('ui.lang', 'en');
        localStorage.setItem('ctap.onboardingDone', '1');
      } catch { /* ignore */ }
    });
    await page.goto(route);
    await expect(page.locator('main').first()).toBeVisible();
    const scan = () => page.evaluate((src) => {
      const re = new RegExp(src, 'i');
      const out: string[] = [];
      const sel = 'button, a, label, h1, h2, h3, h4, th, summary, nav *, header *, [aria-label], [title], [placeholder]';
      for (const el of Array.from(document.querySelectorAll(sel))) {
        if (el.closest('[data-lesson-content], [data-i18n-skip]') || el.matches('[aria-label^="VI - "]')) continue; // language switcher shows the endonym on purpose
        const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join(' ');
        for (const v of [own, el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('placeholder')]) {
          if (v && re.test(v)) out.push(`${el.tagName.toLowerCase()}: ${v.trim().slice(0, 80)}`);
        }
      }
      return [...new Set(out)];
    }, VI_CHARS.source);
    // The EN dictionary is lazy-loaded, so poll until chrome settles instead of a fixed sleep.
    await expect.poll(scan, { timeout: 10_000 }).toEqual([]);
  });
}
