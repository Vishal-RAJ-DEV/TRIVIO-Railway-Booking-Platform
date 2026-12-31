const { test } = require('node:test');
const assert = require('node:assert/strict');

const id = require.resolve('../src/config/prisma');
const db = {
     $transaction: tasks => Promise.all(tasks),
     helpRequest: {
          count: () => 15,
          findMany: query => [query],
          create: ({ data }) => data,
          updateMany: () => ({ count: 0 }),
     },
};
require.cache[id] = { id, loaded: true, exports: db };
const help = require('../src/services/help.service');
const { normalize } = require('../src/services/travel.service');

test('support request ownership, staff queue and pagination are server controlled', async () => {
     const result = await help.list('owner', { userId: 'other', answered: 'true', page: '2' });
     assert.deepEqual(result.items[0].where, { userId: 'owner' });
     assert.equal(result.items[0].skip, 10);
     assert.equal(result.totalPages, 2);
     assert.equal(result.items[0].select.userId, undefined);
     assert.deepEqual((await help.list(null, {})).items[0].where, { repliedAt: null });
     await assert.rejects(help.list('owner', { page: '-1' }), /Invalid/);
});

test('reject empty or oversized messages, unexpected fields and duplicate replies', async () => {
     for (const message of [' '.repeat(20), 'x'.repeat(801), 25]) {
          assert.throws(() => help.ask('owner', { category: 'Account', message }), /characters/);
     }
     const data = help.ask('owner', { category: 'Account', message: '  Where is my profile? ', reply: 'fake', userId: 'other' });
     assert.deepEqual(data, { userId: 'owner', message: 'Where is my profile?', category: 'Account' });
     await assert.rejects(help.answer('answered', 'Please open your profile.'), /already answered/);
});

test('saved searches retain only supported fare and group filters', () => {
     const search = { kind: 'SEARCH', from: 'JP', to: 'AF', budget: '500', party: '4' };
     const { details } = normalize(search);
     assert.equal(details.budget, '500');
     assert.equal(details.party, '4');
     assert.throws(() => normalize({ ...search, party: '7' }), /Invalid search/);
     assert.throws(() => normalize({ ...search, budget: '-1' }), /Invalid search/);
});
