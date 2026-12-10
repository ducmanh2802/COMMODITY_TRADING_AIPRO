import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import fs from 'node:fs';

/** App opened without a working data server: static deploy (HTML 404 for /api) or server down (network abort). */
const require_ = createRequire(import.meta.url);
let axeSrc = '';
try { axeSrc = fs.readFileSync(require_.resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* not installed */ }

async function prep(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem('ctap.onboardingDone', '1'); sessionStorage.clear(); } catch { /* ignore */ }
  });
}

async function staticDeploy(page: Page) {
  await page.route('**/api/**', (r) =>
    r.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html><html><head><title>404</title></head><body>The page could not be found</body></html>' })
  );
}

async function axeBad(page: Page): Promise<string[]> {
  if (!axeSrc) return [];
  await page.addScriptTag({ content: axeSrc });
  return page.evaluate(async () => {
    const r = await (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.impact} ${v.id} ${v.nodes[0].target.join(' ').slice(0, 100)}`);
  });
}

for (const width of [390, 1440]) {
  test(`static deploy shows setup banner, no raw English, axe clean (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await prep(page);
    await staticDeploy(page);
    await page.goto('/');
    const banner = page.getByTestId('backend-banner');
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(banner).toHaveAttribute('data-backend-state', 'static-deploy');
    await expect(banner).toContainText('npm run dev');
    await expect(banner).toContainText('http://localhost:3000');
    const body = (await page.locator('body').innerText());
    expect(body).not.toMatch(/Unexpected token|not valid JSON|Failed to fetch|HTTP 404/);
    expect(await axeBad(page)).toEqual([]);

    // Dismissible for the session.
    await banner.getByRole('button', { name: 'Ẩn thông báo' }).click();
    await expect(banner).toHaveCount(0);
  });
}

test('server down (/api/health aborts) shows unreachable banner with working retry', async ({ page }) => {
  await prep(page);
  let down = true;
  await page.route('**/api/**', (r) => (down ? r.abort('connectionrefused') : r.fulfill({ status: 404, contentType: 'text/html', body: '<html></html>' })));
  await page.goto('/');
  const banner = page.getByTestId('backend-banner');
  await expect(banner).toBeVisible({ timeout: 30_000 });
  await expect(banner).toHaveAttribute('data-backend-state', 'unreachable');
  await expect(banner).toContainText('Không kết nối được máy chủ dữ liệu');
  down = false;
  await banner.getByRole('button', { name: 'Thử kết nối lại' }).click();
  await expect(banner).toHaveAttribute('data-backend-state', 'static-deploy', { timeout: 20_000 });
});
