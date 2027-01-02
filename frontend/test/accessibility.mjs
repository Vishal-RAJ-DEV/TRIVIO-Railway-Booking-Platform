import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import axe from 'axe-core';

const id = '11111111-2222-3333-4444-555555555555';
const booking = {
  id, pnr: '1000000001', cancellationQuote: { fee: 0, refund: 385, policy: 'FULL_REFUND' }, status: 'CONFIRMED', trainName: 'Test Express', trainNumber: '12345',
  departureDate: '2027-01-01', createdAt: '2026-12-30T10:00:00Z',
  paymentStatus: 'CAPTURED', receipt: { reference: 'demo', amount: 385, refunds: [] },
  totalAmount: 385, seatCount: 1, seats: [{ seatId: 'A', seatNumber: 1, seatType: 'LOWER', price: 385 }],
  journey: {
    from: { name: 'New Delhi', code: 'NDLS' }, to: { name: 'Mumbai Central', code: 'MMCT' },
    boardingAt: '2027-01-01T08:00:00Z', arrivalAt: '2027-01-02T05:00:00Z',
  },
  passengers: [{ name: 'Example Passenger', age: 30, gender: 'FEMALE', seatId: 'A' }],
};
const staff = { role: 'SUPPORT', permissions: ['users.read', 'bookings.read', 'notes.write'] };
const fixtures = {
  '/api/users/user/profile': { data: { id: 'sample', firstName: 'Test', lastName: 'User' } },
  '/api/admins/access': staff,
  '/api/admins/diagnostics': { data: {
    uptime: 75, circuits: [{ service: 'booking-service', state: 'CLOSED' }],
    stations: { hits: 2, misses: 1, joined: 0, failures: 0 },
    routes: [{ route: 'GET /bookings/bookings/:bookingId', requests: 50, errors: 0, throttled: 1, averageMs: 30, maxMs: 70 }],
  } },
  '/api/admins/help': { data: { total: 0, items: [] } },
  '/api/users/user/help': { data: { total: 0, items: [] } },
  '/api/admins/bookings': { data: { items: [], total: 0, totalPages: 0 } },
  '/api/bookings/alerts': { data: { unread: 0, items: [] } },
  '/api/users/user/travel-saves': { data: [] },
  '/api/bookings/standby': { data: [] },
  '/api/bookings/bookings': { data: { bookings: [], pagination: { totalPages: 0 } } },
  ['/api/bookings/bookings/' + id]: { data: booking },
};
const server = await preview({ preview: { host: '127.0.0.1', port: 5190, open: false } });
let browser;
try {
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const page = await browser.newPage({ baseURL: origin, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(origin).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    await delay(180);
    if (!fixtures[url.pathname] || route.request().method() !== 'GET') {
      failures.push('Unexpected request ' + url.pathname);
      return route.abort();
    }
    if (url.pathname === '/api/admins/access' && new URL(page.url()).pathname === '/admin/diagnostics') {
      return route.fulfill({ json: { role: 'ADMINISTRATOR', permissions: ['audit.read'] } });
    }
    return route.fulfill({ json: fixtures[url.pathname] });
  });

  async function check(path, width) {
    await page.setViewportSize({ width, height: 720 });
    console.log(path, width);
    await page.goto(path);
    await page.locator('main h1').first().waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(new URL(page.url()).pathname, path.split('?')[0]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 1) failures.push(path + ' overflow ' + overflow + 'px at ' + width);
    if (path.endsWith('/ticket') || path.endsWith('/receipt')) {
      await page.emulateMedia({ media: 'print' });
      await page.locator('.document-sheet').waitFor();
      assert.equal(await page.locator('.document-controls').isVisible(), false);
      assert.match(await page.locator('.document-sheet').innerText(), /Not valid for travel/);
      assert.equal(await page.locator('header').first().isVisible(), false);
      await page.emulateMedia({ media: 'screen' });
    }
    if (width === 640) {
      const zoomOverflow = await page.evaluate(() => {
        document.documentElement.style.zoom = '200%';
        return document.documentElement.scrollWidth - innerWidth;
      });
      if (zoomOverflow > 1) failures.push(path + ' overflow at 200% CSS zoom');
      return;
    }
    await page.addScriptTag({ content: axe.source });
    const issues = await page.evaluate(async () => {
      const result = await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
      return result.violations.map(v => v.id + ' ' + v.nodes.map(n => n.target.join(' ')).join(', '));
    });
    if (issues.length) console.log(issues);
    for (const issue of issues) failures.push(path + ' ' + issue);
  }

  for (const width of [640, 320]) {
    for (const path of ['/', '/search', '/account/profile', '/account', '/forgot-password', '/inbox', '/saved', '/bookings', '/admin', '/admin/help', '/admin/diagnostics', '/help', '/help?tab=support',
      '/bookings/' + id + '/ticket', '/bookings/' + id + '/receipt', '/bookings/' + id]) await check(path, width);
  }
  const key = name => page.keyboard.press(name);
  const focused = locator => locator.evaluate(el => document.activeElement === el);
  const cancel = page.getByRole('button', { name: 'Cancel Booking', exact: true });
  await cancel.focus();
  await key('Enter');
  const dialog = page.getByRole('dialog', { name: 'Cancel Booking?' });
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /Expected refund.*385/);
  assert.match(await dialog.innerText(), /Cancellation fee.*0/);
  assert.ok(await focused(dialog.getByRole('button', { name: 'Cancel', exact: true })));
  await key('Tab');
  assert.ok(await focused(dialog.getByRole('button', { name: 'Yes, Cancel' })));
  await key('Shift+Tab');
  assert.ok(await focused(dialog.getByRole('button', { name: 'Cancel', exact: true })));
  await key('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await focused(cancel));
  await page.reload();
  await cancel.waitFor();
  await key('Tab');
  assert.ok(await focused(page.getByText('Skip to main content')));
  await key('Enter');
  assert.ok(await focused(page.locator('main')));
  const toggle = page.getByRole('button', { name: /navigation menu/ });
  await toggle.focus();
  await key('Enter');
  await key('Tab');
  await key('Escape');
  assert.ok(await focused(toggle));
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await key('Enter');
  await key('Tab');
  await key('Tab');
  await key('Enter');
  await page.waitForURL('**/search');
  await page.locator('main:focus').waitFor();
  assert.deepEqual(failures, []);
  console.log('Mobile layouts, axe checks, reload, keyboard navigation and modal focus passed.');
} finally {
  await browser?.close();
  await server.close();
}
