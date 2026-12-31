const prisma = require('../config/prisma');
const { BadRequestError, NotFoundError } = require('../utils/error');

async function list(userId, query) {
     const unread = await prisma.travelAlert.count({ where: { userId, readAt: null } });
     if (query.count === '1') return { unread };
     const before = Number(query.before);
     if (query.before != null && (!Number.isSafeInteger(before) || before < 1 || before > 2147483647)) {
          throw new BadRequestError('Invalid inbox cursor');
     }
     const items = await prisma.travelAlert.findMany({
          where: { userId, ...(before && { id: { lt: before } }) },
          orderBy: { id: 'desc' }, take: 21,
          select: { id: true, kind: true, createdAt: true, readAt: true,
               booking: { select: { id: true, pnr: true, trainName: true, status: true, lockExpiresAt: true } } },
     });
     const more = items.length > 20;
     if (more) items.pop();
     return { unread, items, next: more ? items.at(-1).id : null };
}

async function markRead(userId, id) {
     if (id !== 'all' && (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647)) {
          throw new BadRequestError('Invalid alert');
     }
     const where = { userId, ...(id === 'all' ? {} : { id: Number(id) }) };
     const { count } = await prisma.travelAlert.updateMany({ where: { ...where, readAt: null }, data: { readAt: new Date() } });
     if (!count && id !== 'all' && !await prisma.travelAlert.findFirst({ where })) throw new NotFoundError('Alert not found');
     return { count };
}

module.exports = { list, markRead };
