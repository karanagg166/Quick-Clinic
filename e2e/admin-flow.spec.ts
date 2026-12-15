import { test, expect } from '@playwright/test';

for (const path of ['/admin/onboarding', '/admin/logs']) {
  test(`signed-out visitors to ${path} are sent to login`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(url =>
      url.pathname === '/auth/login' && url.searchParams.get('next') === path
    );
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  });
}
