import type { Page } from '@playwright/test';

/**
 * Elements under `main` whose right edge passes the viewport (1px tolerance).
 * Skips content inside genuine horizontal scrollers and closed <details>.
 */
export async function overflowOffenders(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    document.querySelectorAll('main *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (el.closest('details:not([open])') && !el.matches('summary') && !el.closest('summary')) return;
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      for (let p = el.parentElement; p && p.tagName !== 'MAIN'; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return;
      }
      if (r.right > vw + 1) {
        const txt = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
        out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)} over=${(r.right - vw).toFixed(1)}px "${txt}"`);
      }
    });
    return out;
  });
}

export async function docOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
