import { test, expect } from '@playwright/test';

/** Cold-start seeding: /api/status reports historySeed.seeding=true and candles are empty -> honest note. */
test('charts empty state shows history-seeding note while seeding', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('ctap.onboardingDone', '1'); sessionStorage.clear(); } catch { /* ignore */ }
  });
  await page.route('**/api/status', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.historySeed = { seeding: true, status: 'seeding', pending: [], seeded: [], failed: [] };
    await route.fulfill({ response: res, json, headers: { ...res.headers(), 'cache-control': 'no-store' } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/bieu-do');
  await expect(page.locator('main').first()).toBeVisible();
  const note = page.getByTestId('history-seed-note').first();
  await expect(note).toBeVisible();
  await expect(note).toContainText('Đang nạp dữ liệu lịch sử');
});
