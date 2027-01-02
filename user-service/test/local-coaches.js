const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { departureDates } = require('../../admin-service/prisma/railway.data');
require('dotenv').config();

test('class choice survives login and reload, combined fare reaches passenger entry', async t => {
     const { config } = require('../src/config');
     assert.equal(config.NODE_ENV, 'development');
     for (const url of [config.DATABASE_URL, config.REDIS_URL]) {
          assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
     }
     assert.equal(new URL(config.DATABASE_URL).pathname, '/user_service_database');
     const ui = createRequire(path.resolve(process.env.FRONTEND_PATH || path.resolve(__dirname, '../../frontend'), 'package.json'));
     const { chromium } = ui('playwright-core');
     const prisma = require('../src/config/prisma');
     const { redis } = require('../src/config/redis');
     const id = randomUUID();
     const email = id + '@example.invalid';
     const password = randomUUID();
     t.after(async () => {
          try {
               await prisma.user.deleteMany({ where: { id } });
               await redis.del('user:' + id, 'sessions:' + id);
          } finally {
               redis.disconnect();
               await prisma.$disconnect();
          }
     });
     await prisma.user.create({ data: {
          id, email, password: await bcrypt.hash(password, 10), emailVerified: true,
          firstName: 'Local', lastName: 'Fixture',
     } });
     // Use a date inside the seeded window even when the last seed ran a few days ago.
     const date = departureDates()[5];
     const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
     try {
          const page = await browser.newPage({ viewport: { width: 320, height: 720 } });
          await page.route('**/*', route => new URL(route.request().url()).origin === 'http://localhost:3000'
               ? route.continue() : route.abort());
          const button = name => page.getByRole('button', { name });
          const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
          await page.goto('http://localhost:3000/search?from=NDLS&to=MMCT&date=' + date);
          await button(/AC 2-tier/).click();
          await page.getByLabel('Email address').fill(email);
          await page.getByLabel('Password', { exact: true }).fill(password);
          await page.getByLabel('Password', { exact: true }).press('Enter');
          await button(/^#A1-1 /).waitFor();
          await page.reload();
          await button(/^#A1-1 /).waitFor();
          await fits();
          assert.equal(await button(/^Middle$/).count(), 0);
          await button(/^#A1-1 /).click();
          await button(/^B2/).click();
          await button(/^Middle$/).click();
          await button(/^#B2-2 /).click();
          await page.getByText(/3,100/).waitFor();
          await fits();
          await button(/Proceed to Booking/).click();
          await page.getByRole('heading', { name: 'Passenger details', level: 1 }).waitFor();
          const text = await page.locator('main').innerText();
          for (const expected of ['A1-1', 'B2-2', '3,100']) assert.ok(text.includes(expected), expected);
          await fits();
          await page.goto('http://localhost:3000/search?from=NDLS&to=MMCT&date=' + date);
          await button('Save search').click();
          await page.getByText(/View saved trips/).waitFor();
          const demo = page.getByRole('article').filter({ hasText: '99007' });
          await demo.getByRole('button', { name: 'Favourite train' }).click();
          await demo.getByText(/View saved trips/).click();
          await page.reload();
          await page.getByText('Favourite train 99007').waitFor();
          await page.getByText('Saved search').waitFor();
          await fits();
          await page.getByRole('article').filter({ hasText: '99007' }).getByText('Check trains').click();
          await page.getByText(/Show all trains/).waitFor();
          await page.getByText(/View timetable/).click();
          await page.getByText(/No staff report|Reported /).waitFor();
          await fits();
          await page.goto('http://localhost:3000/inbox');
          await page.getByText(/Seat offers and booking updates/).waitFor();
          await fits();
     } finally {
          await browser.close();
     }
});
