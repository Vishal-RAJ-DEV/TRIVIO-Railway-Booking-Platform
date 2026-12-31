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
     const ui = createRequire(path.resolve(process.env.FRONTEND_PATH || '../tmp/trivio/frontend', 'package.json'));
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
     const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
     try {
          const page = await browser.newPage({ viewport: { width: 320, height: 720 } });
          await page.route('**/*', route => new URL(route.request().url()).origin === 'http://localhost:3000'
               ? route.continue() : route.abort());
          const button = name => page.getByRole('button', { name });
          const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
          await page.goto('http://localhost:3000/search?from=NDLS&to=MMCT&date=' + departureDates().at(-1));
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
     } finally {
          await browser.close();
     }
});
