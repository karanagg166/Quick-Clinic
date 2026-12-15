import { expect, type Page } from '@playwright/test';

export async function loginPatient(page: Page) {
  await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email', { exact: true }).fill('browser@example.test');
  await page.getByLabel('Password', { exact: true }).fill('browser-test-password');
  const response = page.waitForResponse(r => r.url().endsWith('/api/user/login') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page).toHaveURL(/\/patient$/);
}
