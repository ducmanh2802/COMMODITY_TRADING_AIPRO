import { test, expect, type Page } from '@playwright/test';

/** B4: opt-in "alert when trend changes" toggle in the watchlist push card. API and browser push are mocked (test fixtures). */
async function open(page: Page, bodies: Array<Record<string, unknown>>) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('ctap.onboardingDone', '1');
      const items = ['GC', 'CL'].map((s) => ({ instrumentId: s, note: '', zone: null, createdAt: '2025-01-01T00:00:00Z', lastTriggeredAt: null, inZone: null }));
      localStorage.setItem('ctap.watchlist', JSON.stringify({ version: 1, items }));
    } catch { /* ignore */ }
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/e2e', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/e2e', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => true };
    const reg = { addEventListener: () => undefined, pushManager: { getSubscription: async () => sub, subscribe: async () => sub } };
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: null, addEventListener: () => undefined, getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg) }, configurable: true });
    Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true });
  });
  await page.route('**/api/notify/push/key', (r) => r.fulfill({ json: { publicKey: 'AAAA' } }));
  await page.route('**/api/notify/email/status', (r) => r.fulfill({ json: { configured: false } }));
  await page.route('**/api/notify/telegram/status', (r) => r.fulfill({ json: { configured: false, bot: null, linked: false, enabled: false, radar: false } }));
  await page.route('**/api/notify/push/subscribe', async (r) => {
    bodies.push(r.request().postDataJSON() as Record<string, unknown>);
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto('/');
  await page.locator('nav:visible li > button:visible').filter({ hasText: /Giá & thị trường/ }).first().click();
  await page.locator('main').getByRole('button', { name: /Mã theo dõi/ }).first().click();
}

test('trend-change alert toggle: default off, on sends watched symbols, off clears', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = [];
  await open(page, bodies);
  const toggle = page.getByTestId('tal-toggle');
  await expect(toggle).toBeVisible({ timeout: 20_000 });
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText('Báo khi xu hướng đổi')).toBeVisible();
  const box = await toggle.locator('xpath=ancestor::label').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);

  await toggle.check();
  await expect.poll(() => bodies.at(-1)?.trendAlerts, { timeout: 10_000 }).toBe(true);
  expect(bodies.at(-1)?.trendSymbols).toEqual(['GC', 'CL']);
  await expect(page.getByText('Xem giải thích').first()).toBeVisible();

  await toggle.uncheck();
  await expect.poll(() => bodies.at(-1)?.trendAlerts, { timeout: 10_000 }).toBe(false);
});
