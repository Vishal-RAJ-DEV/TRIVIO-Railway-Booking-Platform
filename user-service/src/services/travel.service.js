const prisma = require('../config/prisma');
const { BadRequestError, NotFoundError } = require('../utils/error');

const filters = {
     sort: ['departure', 'arrival', 'time', 'fare', 'seats'],
     berth: ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'],
     period: ['0', '1', '2', '3'],
     available: ['1'],
     budget: ['500', '1000', '1500', '2000'],
     party: ['2', '3', '4', '5', '6'],
};

function normalize(input) {
     const { kind, trainNumber } = input;
     const code = s => typeof s === 'string' && /^[a-z0-9]{1,10}$/i.test(s) ? s.toUpperCase() : '';
     const from = code(input.from);
     const to = code(input.to);
     if (!from || !to || from === to) throw new BadRequestError('Choose two different stations');
     const details = { from, to };
     if (kind === 'TRAIN') {
          if (!code(trainNumber)) throw new BadRequestError('Invalid train number');
          details.trainNumber = code(trainNumber);
     } else if (kind === 'SEARCH') {
          for (const [name, allowed] of Object.entries(filters)) {
               if (input[name] == null || input[name] === '') continue;
               if (!allowed.includes(input[name])) throw new BadRequestError('Invalid search filter');
               details[name] = input[name];
          }
     } else throw new BadRequestError('Choose a train or search');
     return { kind, details, key: JSON.stringify(details) };
}

const select = { id: true, kind: true, details: true };
const list = userId => prisma.travelSave.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select });

function save(userId, input) {
     const { kind, details, key } = normalize(input);
     return prisma.travelSave.upsert({
          where: { userId_kind_key: { userId, kind, key } },
          create: { userId, kind, details, key }, update: { details }, select,
     });
}

async function remove(userId, id) {
     const result = await prisma.travelSave.deleteMany({ where: { userId, id } });
     if (!result.count) throw new NotFoundError('Saved item not found');
     return { id };
}

module.exports = { normalize, list, save, remove };
