import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

function resolveAdminCredentials(): { email: string; password: string } {
  if (process.env.E2E_ADMIN_PASSWORD) {
    return {
      email: process.env.E2E_ADMIN_EMAIL || 'admin@stagepass.dev',
      password: process.env.E2E_ADMIN_PASSWORD,
    };
  }

  const rootEnvPath = path.resolve(process.cwd(), '..', '.env');
  if (fs.existsSync(rootEnvPath)) {
    const raw = fs.readFileSync(rootEnvPath, 'utf8');
    const entries = Object.fromEntries(
      raw
        .split(/\r?\n/)
        .filter((line) => line && !line.startsWith('#') && line.includes('='))
        .map((line) => {
          const eq = line.indexOf('=');
          return [line.slice(0, eq).trim(), line.slice(eq + 1).trim()];
        }),
    );
    if (entries.SEED_ADMIN_PASSWORD) {
      return {
        email: entries.SEED_ADMIN_EMAIL || 'admin@stagepass.dev',
        password: entries.SEED_ADMIN_PASSWORD,
      };
    }
  }

  throw new Error(
    'Set E2E_ADMIN_PASSWORD (or configure SEED_ADMIN_PASSWORD in root .env) to run Playwright admin E2E scenarios.',
  );
}

test.describe('StagePass Full-Stack Browser QA', () => {
  test('desktop 1280x800 full attendee + idempotency recovery + cancellation + admin journey', async ({
    browser,
  }) => {
    const adminCreds = resolveAdminCredentials();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unexpectedNetworkFailures: Array<{ url: string; status?: number; failure?: string }> = [];
    let allowInjectedFault = false;

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error' && !allowInjectedFault) {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('requestfailed', (req) => {
      if (!allowInjectedFault) {
        unexpectedNetworkFailures.push({ url: req.url(), failure: req.failure()?.errorText });
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !allowInjectedFault) {
        unexpectedNetworkFailures.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toHaveText('Upcoming Events');
    const initialCards = await page.locator('article.card').count();
    expect(initialCards).toBeGreaterThanOrEqual(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // Keyboard Tab focus traversal
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName);
    expect(activeTag).toBe('A');

    // Search & filter reset
    await page.fill('#search-events', 'Synth');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/events') && r.url().includes('search=Synth')),
      page.click('button:has-text("Apply")'),
    ]);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    expect(await page.locator('article.card').count()).toBe(1);

    await page.fill('#search-events', 'nonexistent-query-xyz');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/events') && r.url().includes('nonexistent')),
      page.click('button:has-text("Apply")'),
    ]);
    await expect(page.locator('button:has-text("Reset filters")')).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/events') && !r.url().includes('search=')),
      page.click('button:has-text("Reset filters")'),
    ]);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    expect(await page.locator('article.card').count()).toBeGreaterThanOrEqual(initialCards);

    // Registration
    const qaEmail = `qa_pw_${Date.now()}@stagepass.test`;
    const qaPass = 'QaPlaywright123!';
    await page.click('a[href="/register"]');
    await page.fill('#register-name', 'Playwright QA User');
    await page.fill('#register-email', qaEmail);
    await page.fill('#register-password', qaPass);
    await page.click('button:has-text("Create Account")');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.navbar .badge')).toContainText('Playwright QA User');
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));

    // Unauthorized access guard as USER
    await page.goto('/admin/events', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/$/);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));

    // Navigate to first event detail & refresh/session check
    await page.locator('article.card a[href^="/events/"]').first().click();
    await expect(page.locator('#ticket-quantity')).toBeVisible();
    const eventId = page.url().split('/events/')[1];
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('button:has-text("Log out")')).toBeVisible();

    // Inject transient 503 on POST /events/:id/book -> freeze quantity & persist key across reload
    allowInjectedFault = true;
    let injectedOnce = false;
    await page.route('**/api/events/*/book', async (route) => {
      if (!injectedOnce && route.request().method() === 'POST') {
        injectedOnce = true;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated transient error' }),
        });
        return;
      }
      await route.continue();
    });

    await page.selectOption('#ticket-quantity', '2');
    await page.click('button:has-text("Book 2 Tickets")');
    await expect(page.locator('text=idempotency key and quantity are locked')).toBeVisible();
    await expect(page.locator('#ticket-quantity')).toBeDisabled();

    const pendingRecord = await page.evaluate((id) => {
      const keyName = Object.keys(sessionStorage).find(
        (k) => k.startsWith('stagepass_pending_booking:') && k.endsWith(`:${id}`),
      );
      return keyName ? { keyName, value: sessionStorage.getItem(keyName) } : null;
    }, eventId);
    expect(pendingRecord?.value).toBeTruthy();
    // Key must be user-scoped: stagepass_pending_booking:<userId>:<eventId>
    expect(pendingRecord?.keyName.split(':')).toHaveLength(3);
    const parsedPending = JSON.parse(pendingRecord?.value as string) as {
      key: string;
      quantity: number;
    };

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('text=Previous booking attempt was interrupted')).toBeVisible();
    await expect(page.locator('#ticket-quantity')).toBeDisabled();

    allowInjectedFault = false;
    await page.unroute('**/api/events/*/book');

    const [retryReq] = await Promise.all([
      page.waitForRequest((req) => req.url().endsWith('/book') && req.method() === 'POST'),
      page.click('button:has-text("Book 2 Tickets")'),
    ]);
    expect(retryReq.headers()['idempotency-key']).toBe(parsedPending.key);
    await expect(page.locator('text=Booking Confirmed')).toBeVisible();
    await expect(page.locator('#ticket-quantity')).toBeEnabled();
    expect(
      await page.evaluate(
        (k) => (k ? sessionStorage.getItem(k) : null),
        pendingRecord?.keyName ?? '',
      ),
    ).toBeNull();

    // My Bookings & cancellation
    await page.click('a[href="/bookings"]');
    await expect(page).toHaveURL(/\/bookings$/);
    await page.click('button:has-text("Cancel Booking")');
    await page.click('button:has-text("Confirm Cancel")');
    await expect(page.locator('text=cancelled and seats restored')).toBeVisible();

    // Logout & Login as QA user
    await page.click('button:has-text("Log out")');
    await page.click('a[href="/login"]');
    await page.fill('#login-email', qaEmail);
    await page.fill('#login-password', qaPass);
    await page.click('button:has-text("Log in")');
    await expect(page).toHaveURL(/\/$/);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    await expect(page.locator('article.card').first()).toBeVisible();
    await page.click('button:has-text("Log out")');

    // Admin login, session restoration, event create + add seats + edit details
    await page.click('a[href="/login"]');
    await page.fill('#login-email', adminCreds.email);
    await page.fill('#login-password', adminCreds.password);
    await page.click('button:has-text("Log in")');
    await expect(page).toHaveURL(/\/$/);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    await expect(page.locator('article.card').first()).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/events') && r.url().includes('includePast=true')),
      page.click('a[href="/admin/events"]'),
    ]);
    await expect(page).toHaveURL(/\/admin\/events$/);
    await expect(page.locator('article.card').first()).toBeVisible();
    await page.waitForTimeout(100);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('h2:has-text("Managed Events")')).toBeVisible();

    const tempCode = `PW-${Date.now().toString().slice(-6)}`;
    const tempTitle = `PW E2E Draft ${Date.now()}`;
    await page.fill('#admin-code', tempCode);
    await page.fill('#admin-title', tempTitle);
    await page.fill('#admin-venue', 'QA Theater Hall');
    await page.fill('#admin-city', 'Bengaluru');
    await page.fill('#admin-price', '15.00');
    await page.fill('#admin-seats', '50');
    await page.selectOption('#admin-status', 'DRAFT');
    await page.fill('#admin-description', 'Repeatable Playwright verification event.');
    await page.click('button:has-text("Create Event")');
    await expect(page.locator(`h3:has-text("${tempTitle}")`)).toBeVisible();

    const draftCard = page.locator('article.card', { hasText: tempTitle });
    await draftCard.locator(`input[aria-label="Add seats for ${tempTitle}"]`).fill('10');
    await draftCard.locator('button:has-text("Add Seats")').click();
    await expect(page.locator('text=Added 10 seats')).toBeVisible();

    await draftCard.locator('button:has-text("Edit Details")').click();
    const updatedTitle = `${tempTitle} Updated`;
    await page.fill('#edit-title', updatedTitle);
    await page.click('button:has-text("Save Event Changes")');
    await expect(page.locator(`h3:has-text("${updatedTitle}")`)).toBeVisible();

    const updatedCard = page.locator('article.card', { hasText: updatedTitle });
    await updatedCard.locator('button:has-text("Delete Event")').click();
    await updatedCard.locator('button:has-text("Confirm Delete Event")').click();
    await expect(page.locator(`text=Deleted event "${updatedTitle}"`)).toBeVisible();
    await page.waitForLoadState('networkidle');

    await context.close();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(unexpectedNetworkFailures).toEqual([]);
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test(`responsive viewport ${viewport.width}x${viewport.height} renders without horizontal overflow`, async ({
      browser,
    }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const networkFailures: Array<{ url: string; status?: number; failure?: string }> = [];

      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('requestfailed', (req) =>
        networkFailures.push({ url: req.url(), failure: req.failure()?.errorText }),
      );
      page.on('response', (res) => {
        if (res.status() >= 400) networkFailures.push({ url: res.url(), status: res.status() });
      });

      await page.goto('/', { waitUntil: 'networkidle' });
      await expect(page.locator('article.card').first()).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);

      await page.locator('article.card a[href^="/events/"]').first().click();
      await expect(page.locator('h1')).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);

      await context.close();
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(networkFailures).toEqual([]);
    });
  }
});
