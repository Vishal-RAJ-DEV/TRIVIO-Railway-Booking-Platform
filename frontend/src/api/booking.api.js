import client from './client';

export const bookingApi = {
  byPnr: pnr => client.get('/bookings/pnr/' + encodeURIComponent(pnr)).then(r => r.data.data),
  standby: () => client.get('/bookings/standby').then(r => r.data.data),
  joinStandby: data => client.post('/bookings/standby', data).then(r => r.data.data),
  leaveStandby: id => client.delete('/bookings/standby/' + id),
  journey: (id, from, to) => client.get('/bookings/journeys/' + encodeURIComponent(id), {
    params: { from, to },
  }).then((r) => r.data.data),

  create: (data) => client.post('/bookings/bookings', data).then((r) => r.data),

  list: (status, page = 1, limit = 10, period, search) => {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (period) qs.set('period', period);
    if (search) qs.set('search', search);
    qs.set('page', page);
    qs.set('limit', limit);
    return client.get(`/bookings/bookings?${qs.toString()}`).then((r) => r.data);
  },

  getById: (id) => client.get(`/bookings/bookings/${id}`).then((r) => r.data),

  verifyPayment: (id, data) => client.post(`/bookings/bookings/${id}/verify-payment`, data).then((r) => r.data),

  cancelPassenger: (id, passengerId) => client.post(`/bookings/bookings/${id}/passengers/${passengerId}/cancel`),
  cancel: (id, replacementPnr) => client.post(`/bookings/bookings/${id}/cancel`, replacementPnr ? { replacementPnr } : undefined).then((r) => r.data),
};
