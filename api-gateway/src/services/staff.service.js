const { outbound } = require('../../../shared/utils/trace');
const { requestId } = require('../../../shared/utils/requestLog');
const axios = require('axios');
const { config } = require('../config');
const { ServiceUnavailableError } = require('../utils/error');

const protectedId = id => config.ADMIN_USER_IDS.includes(id);

async function callService(actorId, service, path, options = {}) {
     if (!config.INTERNAL_SERVICE_KEY) throw new ServiceUnavailableError('Staff access is not configured');
     const response = await outbound(service.toLowerCase() + '-service', options.method || 'GET', () => axios({
          baseURL: config.SERVICES[service + '_SERVICE_URL'], url: path, timeout: 12000, maxRedirects: 0,
          headers: { 'x-request-id': requestId(), 'x-user-id': actorId, 'x-internal-service-key': config.INTERNAL_SERVICE_KEY },
          ...options,
     }));
     return response.data;
}

function staffUser(user) {
     const protectedAccount = protectedId(user.id);
     return { ...user, protectedAccount, role: protectedAccount ? 'ADMINISTRATOR' : user.role };
}

async function payments(call, params) {
     const page = (await call('PAYMENT', '/staff/payments', { params })).data;
     const states = (await call('BOOKING', '/staff/states', {
          method: 'POST', data: { ids: page.items.map(order => order.bookingId) },
     })).data;
     for (const item of page.items) {
          const booking = states.find(row => row.id === item.bookingId && row.paymentOrderId === item.id);
          item.bookingStatus = booking?.status || 'UNMATCHED';
          item.review = item.status === 'CAPTURED' && item.bookingStatus !== 'CONFIRMED';
          item.retryEligible = item.status === 'CAPTURED' && item.bookingStatus === 'CANCELLED' &&
               !!item.gatewayPaymentId && item.refunds.every(row => row.status === 'FAILED');
     }
     return page;
}

module.exports = { callService, protectedId, staffUser, payments };
