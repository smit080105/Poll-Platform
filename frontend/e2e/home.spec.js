import { test, expect } from '@playwright/test';

test('renders the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Poll/i);
  await expect(page.getByRole('link', { name: /login/i }).first()).toBeVisible();
});
