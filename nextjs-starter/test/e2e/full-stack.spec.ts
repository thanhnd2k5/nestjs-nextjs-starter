import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';

test('NestJS registration, HttpOnly cookie rotation and logout', async ({ page, context }) => {
  test.skip(process.env.E2E_REAL_API !== 'true', 'Requires sibling Nest build and disposable DB');
  const refreshCookie = async () =>
    (await context.cookies()).find((c) => c.name === 'refresh_token_v2');
  const email = randomUUID() + '@example.com';
  await page.goto('/vi/auth/register');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill('sample-password');
  await page.locator('input[name=confirmPassword]').fill('sample-password');
  const registered = page.waitForResponse(
    (r) => r.url().endsWith('/auth/register') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Đăng ký' }).click();
  const result = await registered;
  expect(result.status()).toBe(201);
  expect(await result.json()).not.toHaveProperty('data.refreshToken');
  await expect(page).toHaveURL(/\/vi\/dashboard/);
  const first = await refreshCookie();
  expect(first?.httpOnly).toBe(true);
  const refreshed = page.waitForResponse(
    (r) => r.url().endsWith('/auth/refresh') && r.request().method() === 'POST',
  );
  await page.reload();
  const rotated = await refreshed;
  expect(rotated.status()).toBe(201);
  expect(await rotated.json()).not.toHaveProperty('data.refreshToken');
  await expect(page.getByText(email, { exact: false })).toBeVisible();
  const second = await refreshCookie();
  expect(second?.httpOnly).toBe(true);
  expect(second?.value !== first?.value).toBe(true);
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).toHaveURL(/\/vi\/auth\/login/);
  expect(await refreshCookie()).toBeUndefined();
});
