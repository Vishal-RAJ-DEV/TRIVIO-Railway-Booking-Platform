const prisma = require('../config/prisma');
const sessions = require('./session.service');
const { roles, pageOf, searchFields } = require('../../../shared/utils/staff');
const { BadRequestError, NotFoundError } = require('../utils/error');

const fields = {
     id: true, firstName: true, lastName: true, email: true, emailVerified: true, createdAt: true,
     access: { select: { role: true, suspended: true } },
};

function summary({ email, access, ...user }) {
     const [name, domain] = email.split('@');
     return { ...user, email: name.slice(0, 1) + '***@' + (domain || '***'),
          role: access?.role || 'PASSENGER', suspended: !!access?.suspended };
}

async function identity(id) {
     const user = await prisma.user.findUnique({ where: { id }, select: { access: true } });
     if (!user) throw new NotFoundError('User not found');
     return { role: user.access?.role || 'PASSENGER', suspended: !!user.access?.suspended };
}

async function getUser(id) {
     const user = await prisma.user.findUnique({ where: { id }, select: fields });
     if (!user) throw new NotFoundError('User not found');
     return summary(user);
}

async function listUsers(query) {
     const where = searchFields(query, ['id', 'firstName', 'lastName']);
     if (where.OR && String(query.search).includes('@')) {
          where.OR.push({ email: { equals: String(query.search).trim(), mode: 'insensitive' } });
     }
     if (query.suspended === 'true') where.access = { is: { suspended: true } };
     if (query.staff === 'true') where.access = { is: { role: { not: 'PASSENGER' } } };
     const result = await pageOf(prisma.user, where, query, { select: fields });
     return { ...result, items: result.items.map(summary) };
}

async function changeAccess(id, operation, role) {
     if (!['suspend', 'restore', 'role', 'revoke'].includes(operation) ||
          (operation === 'role' && !Object.hasOwn(roles, role))) throw new BadRequestError('Invalid account action');
     await prisma.$transaction(async tx => {
          const [user] = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
          if (!user) throw new NotFoundError('User not found');
          if (operation !== 'revoke') {
               const data = operation === 'role' ? { role } : { suspended: operation === 'suspend' };
               await tx.accountAccess.upsert({ where: { userId: id }, create: { userId: id, ...data }, update: data });
          }
          await sessions.revokeAll(id);
     });
     return getUser(id);
}

module.exports = { identity, getUser, listUsers, changeAccess };
