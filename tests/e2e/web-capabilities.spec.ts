import { test, expect, type Page } from '@playwright/test';

/** Web (Vercel) build: /api/status reports capabilities.persistentStorage=false and durable-only features are hidden. */
async function setup(page: Page, persistentStorage: boolean | null) {
  await page.addInitScript(() => {
    try { localStorage.setItem('ctap.onboardingDone', '1'); sessionStorage.clear(); } catch { /* ignore */ }
  });
  if (persistentStorage !== null) {
    await page.route('**/api/status', async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.capabilities = { ...(json.capabilities ?? {}), persistentStorage };
      await route.fulfill({ response: res, json });
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('main').first()).toBeVisible();
}

async function nav(page: Page, name: RegExp) {
  await page.locator('nav:visible li > button:visible').filter({ hasText: name }).first().click();
}

async function openPaper(page: Page) {
  await nav(page, /Của tôi/);
  await page.getByRole('tab', { name: /Giao dịch thử/ }).first().click();
  await expect(page.getByRole('tab', { name: /Thống kê/ }).first()).toBeVisible();
}

test('persistentStorage=false hides contest tab', async ({ page }) => {
  await setup(page, false);
  await openPaper(page);
  await expect(page.getByRole('tab', { name: /Cuộc đua/ })).toHaveCount(0);
});

test('persistentStorage=false: watchlist shows note, no Telegram/Push cards', async ({ page }) => {
  await setup(page, false);
  await nav(page, /Giá & thị trường/);
  await page.locator('main').getByRole('button', { name: /Mã theo dõi/ }).first().click();
  const main = page.locator('main').first();
  await expect(main.getByTestId('persist-only-note')).toBeVisible();
  await expect(main.getByText('Thông báo trên trình duyệt')).toHaveCount(0);
  await expect(main.getByText(/Telegram/i)).toHaveCount(0);
});

test('persistentStorage=false: domestic price entry form replaced by note', async ({ page }) => {
  await setup(page, false);
  await nav(page, /Giá & thị trường/);
  await page.getByRole('tab', { name: /Giá trong nước/ }).first().click();
  await expect(page.locator('main').getByTestId('persist-only-note').first()).toBeVisible();
  await expect(page.locator('main form')).toHaveCount(0);
});

test('persistentStorage=false: data-health CSV import replaced by note', async ({ page }) => {
  await setup(page, false);
  await page.goto('/suc-khoe-du-lieu');
  await page.getByRole('tab', { name: /Nhập CSV/ }).first().click();
  await expect(page.locator('main').getByTestId('persist-only-note')).toBeVisible();
});

test('persistentStorage=false: charts CSV import replaced by note', async ({ page }) => {
  await setup(page, false);
  await page.goto('/bieu-do');
  await page.getByRole('tab', { name: /Lớp phủ kỹ thuật/ }).first().click();
  await page.locator('main').getByRole('button', { name: /Nhập CSV/ }).first().click();
  await expect(page.locator('main').getByTestId('persist-only-note').first()).toBeVisible();
});

test('persistentStorage=false: news and macro record forms replaced by note', async ({ page }) => {
  await setup(page, false);
  const note = page.locator('main [data-testid="persist-only-note"]:visible');
  await page.goto('/tin-tuc');
  await expect(note.first()).toBeVisible();
  await page.getByRole('tab', { name: /Vĩ mô/ }).first().click();
  await page.locator('main summary').filter({ hasText: /Nhập bản ghi/ }).first().click();
  await expect(note.first()).toBeVisible();
});

async function openWeek9Task(page: Page) {
  await nav(page, /Học viện/);
  await page.getByTestId('program-start').click();
  await page.getByRole('button', { name: 'Xem chi tiết lộ trình' }).click();
  await page.getByRole('button', { name: /^Tuần 9\b/ }).click();
  await expect(page.getByTestId('task-w9.contest')).toBeVisible();
  return page.getByTestId('task-w9.contest');
}

test('persistentStorage=false: program contest task has no go-to-contest button', async ({ page }) => {
  await setup(page, false);
  const task = await openWeek9Task(page);
  await expect(task.getByRole('button')).toHaveCount(0);
});

test('control: persistentStorage=true program contest task has go-to-contest button', async ({ page }) => {
  await setup(page, true);
  const task = await openWeek9Task(page);
  await expect(task.getByRole('button', { name: 'Mở cuộc thi' })).toBeVisible();
});

test('control: persistentStorage=true shows contest tab and no note', async ({ page }) => {
  await setup(page, true);
  await openPaper(page);
  await expect(page.getByRole('tab', { name: /Cuộc đua/ }).first()).toBeVisible();
});
