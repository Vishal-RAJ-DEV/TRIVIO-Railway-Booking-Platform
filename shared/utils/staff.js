const roles = {
     PASSENGER: [],
     SUPPORT: ['users.read', 'bookings.read', 'notes.write'],
     OPERATIONS: ['railway.manage'],
     FINANCE: ['payments.read', 'refunds.retry'],
     ADMINISTRATOR: ['users.read', 'users.manage', 'bookings.read', 'notes.write',
          'railway.manage', 'payments.read', 'refunds.retry', 'audit.read'],
};

async function pageOf(model, where, query, options = {}) {
     const page = Math.min(100000, Math.max(1, parseInt(query.page, 10) || 1));
     const limit = 20;
     const [items, total] = await Promise.all([
          model.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
               skip: (page - 1) * limit, take: limit, ...options }),
          model.count({ where }),
     ]);
     return { items, page, total, totalPages: Math.ceil(total / limit) };
}

function searchFields(query, fields) {
     const contains = String(query.search || '').trim().slice(0, 120);
     if (!contains) return {};
     return { OR: fields.map(field => ({ [field]: { contains, mode: 'insensitive' } })) };
}

module.exports = { roles, pageOf, searchFields };
