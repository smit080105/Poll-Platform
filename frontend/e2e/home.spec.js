import { test, expect } from '@playwright/test';

test('renders the landing page', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({
    status: 401,
    json: { error: 'Refresh session not found.' }
  }));
  await page.route('**/api/polls/public**', (route) => route.fulfill({
    json: []
  }));
  await page.goto('/');
  await expect(page).toHaveTitle(/Poll/i);
  await expect(page.getByRole('link', { name: /log in/i }).first()).toBeVisible();
});

test('shows a non-enumerating forgot-password response', async ({ page }) => {
  await page.route('**/api/auth/forgot-password', async (route) => {
    await route.fulfill({
      json: { message: 'If an account exists for that email, a password reset link has been sent.' }
    });
  });

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill('participant@example.com');
  await page.getByRole('button', { name: 'Send reset link' }).click();

  await expect(page.getByRole('status')).toContainText('If an account exists');
});

test('requires sign-in for a private poll', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({
    status: 401,
    json: { error: 'Refresh session not found.' }
  }));
  await page.route('**/api/polls/s/private-poll', (route) => route.fulfill({
    status: 401,
    json: { error: 'Sign in to view this private poll.' }
  }));

  await page.goto('/poll/private-poll');

  await expect(page.getByRole('heading', { name: 'Sign In Required' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign In to Continue' })).toBeVisible();
});

test('logs in and routes a participant to the participant home', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({
    status: 401,
    json: { error: 'Refresh session not found.' }
  }));
  await page.route('**/api/auth/login', (route) => route.fulfill({
    json: {
      token: 'test-access-token',
      user: {
        id: 'participant-1',
        email: 'participant@example.com',
        name: 'Participant',
        role: 'PARTICIPANT'
      }
    }
  }));

  await page.goto('/login');
  await page.getByLabel('Email').fill('participant@example.com');
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('correct-horse-battery');
  await page.getByRole('button', { name: 'Sign In' }).click();

  await expect(page).toHaveURL(/\/home$/);
});

test('organizer can start a poll from a template', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({
    json: {
      token: 'test-access-token',
      user: {
        id: 'organizer-1',
        email: 'organizer@example.com',
        name: 'Organizer',
        role: 'ORGANIZER'
      }
    }
  }));

  await page.goto('/create-poll');
  await page.getByRole('button', { name: 'Event scheduling' }).click();

  await expect(page.getByLabel('Poll Title *')).toHaveValue('Choose an event');
  await expect(page.getByPlaceholder('Option 1')).toHaveValue('Morning');
  await expect(page.getByPlaceholder('Option 2')).toHaveValue('Afternoon');
});

test('dashboard sends server-side filter parameters', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({
    json: {
      token: 'test-access-token',
      user: {
        id: 'organizer-1',
        email: 'organizer@example.com',
        name: 'Organizer',
        role: 'ORGANIZER'
      }
    }
  }));
  const pollRequests = [];
  await page.route('**/api/polls?*', async (route) => {
    pollRequests.push(new URL(route.request().url()));
    await route.fulfill({
      headers: {
        'x-total-count': '1',
        'x-polls-count': '1',
        'x-active-polls': '1',
        'x-total-votes': '0'
      },
      json: []
    });
  });

  await page.goto('/dashboard');
  await page.getByLabel('Search polls').fill('community');
  await page.getByLabel('Filter status').selectOption('ACTIVE');
  await page.getByLabel('Sort polls').selectOption('ENDING');

  await expect.poll(() => pollRequests.some(url =>
    url.searchParams.get('search') === 'community'
    && url.searchParams.get('status') === 'ACTIVE'
    && url.searchParams.get('sort') === 'ENDING'
  ), { timeout: 5000 }).toBe(true);
  await expect(page.getByText('No matching polls')).toBeVisible();
});
