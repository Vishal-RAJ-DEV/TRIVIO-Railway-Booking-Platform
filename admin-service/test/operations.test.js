const { test } = require('node:test');
const assert = require('node:assert/strict');

// The pure validation helpers do not need a running database or generated client.
const db = require.resolve('../src/config/prisma');
require.cache[db] = { id: db, loaded: true, exports: {} };
const { datesFor, reportData } = require('../src/services/operations.service');
delete require.cache[db];

test('weekday batches are inclusive and use origin dates across leap days and year end', () => {
     const range = (start, end, weekdays) => datesFor({ start, end, weekdays }, start);
     assert.deepEqual(range('2028-02-28', '2028-03-01', [1, 2, 2]), ['2028-02-28', '2028-02-29']);
     assert.deepEqual(range('2026-12-31', '2027-01-03', [0, 4]), ['2026-12-31', '2027-01-03']);
});

test('bad dates, stale dates, invalid weekdays and oversized batches fail before publication', () => {
     const base = { start: '2027-01-01', end: '2027-01-31', weekdays: [0,1,2,3,4,5,6] };
     assert.equal(datesFor(base, base.start).length, 31);
     for (const patch of [{ end: '2027-02-01' }, { start: '2026-12-31' }, { end: '2027-02-29' },
          { weekdays: [] }, { weekdays: [7] }, { end: '2027-04-01', weekdays: [2] }]) {
          assert.throws(() => datesFor({ ...base, ...patch }, base.start));
     }
});

test('public reports exclude internal reasons and clear obsolete delays', () => {
     const data = reportData({ runningState: 'ON_TIME', delayMinutes: 30, reason: 'Private', publicNote: '  Resumed  ' });
     assert.equal(data.delayMinutes, null);
     assert.equal(data.publicNote, 'Resumed');
     assert.ok(data.reportedAt instanceof Date);
     assert.ok(!('reason' in data));
     for (const delayMinutes of [-1, 0, 1.5, 1441]) {
          assert.throws(() => reportData({ runningState: 'DELAYED', delayMinutes }));
     }
     assert.throws(() => reportData({ runningState: 'DISRUPTED' }));
     assert.throws(() => reportData({ runningState: 'CANCELLED' }));
});
