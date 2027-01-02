import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

export async function runJourney({ success, email, password, date, key, signature, verifyOutcome, refund, inventory }) {
  const channel = success ? 'chrome' : 'msedge';
  const viewport = success ? { width: 1280, height: 850 } : { width: 390, height: 844 };
  const browser = await chromium.launch({ channel });
  try {
    const baseURL = 'http://localhost:3000';
    const page = await browser.newPage({ viewport, baseURL });
    page.setDefaultTimeout(30000);
    const button = name => page.getByRole('button', { name });
    const status = value => page.getByText('Booking status ' + value, { exact: true }).waitFor({ state: 'attached' });
    await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    await page.addInitScript(() => {
      window.Razorpay = class {
        constructor(options) { this.options = options; }
        on(event, listener) { if (event === 'payment.failed') this.failure = listener; }
        open() { window.testCheckout = this; }
      };
    });
    console.log(channel, 'search and login');
    await page.goto('/search?from=NDLS&to=MMCT&date=' + date);
    await button(/AC 2-tier/).click();
    await page.getByLabel('Email address').fill(email);
    const field = page.getByLabel('Password', { exact: true });
    await field.fill(password);
    await field.press('Enter');
    await button(/^#A1-/).and(page.locator(':enabled')).first().click();
    await button(/Proceed to Booking/).click();
    await page.locator('[name="passengers.0.name"]').fill('Local Traveler');
    await page.locator('[name="passengers.0.age"]').fill('31');
    await page.locator('[name="passengers.0.gender"]').selectOption('OTHER');
    await button(/Review journey/).click();
    await button(/Hold seats and continue/).click();
    await button(/Continue to pay/).waitFor();
    await page.waitForURL(/\/bookings\/[a-f0-9-]+$/);
    const details = page.url();
    const bookingId = new URL(details).pathname.split('/').pop();
    await page.reload();
    await button(/Continue to pay/).click();
    await page.waitForFunction(() => window.testCheckout);
    const { key: actual, ...order } = await page.evaluate(() => {
      const { amount, currency, order_id, key } = window.testCheckout.options;
      return { amount, currency, order_id, key };
    });
    assert.ok(actual === key, 'Expected the isolated checkout key');
    assert.equal(order.currency, 'INR');
    assert.match(order.order_id, /^order_/);
    assert.ok(Number.isInteger(order.amount) && order.amount > 0);
    console.log(channel, 'resumed checkout');
    if (success) {
      await page.evaluate(data => window.testCheckout.options.handler(data), {
        razorpay_payment_id: 'pay_' + order.order_id,
        razorpay_order_id: order.order_id,
        razorpay_signature: signature(order.order_id),
      });
      await status('CONFIRMED');
      await verifyOutcome(order, true);
      await page.getByText('View ticket', { exact: true }).click();
      await page.waitForURL('**/ticket');
      await page.getByText(/Local Traveler/).first().waitFor();
      await page.goto(details);
      await button(/^Cancel Booking$/).click();
      await button(/Yes, Cancel/).click();
      await status('CANCELLED');
      await refund(order);
      await page.reload();
      await page.getByText('View receipt', { exact: true }).click();
      await page.waitForURL('**/receipt');
      await page.getByText(/COMPLETED/i).first().waitFor();
    } else {
      await verifyOutcome(order, false);
      await page.evaluate(() => window.testCheckout.failure());
      await status('FAILED');
    }
    await inventory(bookingId);
    console.log(channel, success ? 'ticket and refund passed' : 'decline passed', 'and seat released');
  } finally {
    await browser.close();
  }
}
