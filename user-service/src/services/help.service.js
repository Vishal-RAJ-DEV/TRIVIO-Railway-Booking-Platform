const prisma = require('../config/prisma');
const { BadRequestError, ConflictError } = require('../utils/error');

const select = { id: true, category: true, message: true, createdAt: true, reply: true, repliedAt: true };

function validate(text) {
     if (typeof text !== 'string' || text.trim().length < 10 || text.trim().length > 800) {
          throw new BadRequestError('Write between 10 and 800 characters');
     }
     return text.trim();
}

function ask(userId, { category, message }) {
     if (!['Booking', 'Payment', 'Refund', 'Account', 'Other'].includes(category)) {
          throw new BadRequestError('Select a support topic');
     }
     return prisma.helpRequest.create({ data: { userId, category, message: validate(message) }, select });
}

async function list(userId, { page = 1, answered }) {
     const index = Number(page);
     if (!Number.isInteger(index) || index < 1 || index > 100000) throw new BadRequestError('Invalid page');
     const open = userId === null && answered !== 'true';
     const where = userId === null ? { repliedAt: open ? null : { not: null } } : { userId };
     const order = open ? 'asc' : 'desc';
     const [total, items] = await prisma.$transaction([
          prisma.helpRequest.count({ where }),
          prisma.helpRequest.findMany({ where, select, orderBy: [{ createdAt: order }, { id: order }],
               skip: (index - 1) * 10, take: 10 }),
     ]);
     return { items, total, totalPages: Math.ceil(total / 10) };
}

async function answer(id, text) {
     const { count } = await prisma.helpRequest.updateMany({
          where: { id, repliedAt: null }, data: { reply: validate(text), repliedAt: new Date() },
     });
     if (!count) throw new ConflictError('Request unavailable or already answered. Refresh the queue.');
     return { id };
}

module.exports = { ask, list, answer };
