import client from './client';

export const adminApi = {
  checkAccess: () => client.get('/admins/access').then((r) => r.data),
  createStation: (data) => client.post('/admins/stations/station', data).then((r) => r.data),
  getStations: (page = 1, limit = 20, search = '') => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) qs.set('search', search);
    return client.get('/admins/stations/station?' + qs.toString()).then((r) => r.data);
  },
  createTrain: (data) => client.post('/admins/trains/train', data).then((r) => r.data),
  getTrains: () => client.get('/admins/trains/train').then((r) => r.data),
  getTrainById: (id) => client.get('/admins/trains/train/' + id).then((r) => r.data),
  createRoute: (data) => client.post('/admins/trains/route', data).then((r) => r.data),
  createSchedule: (data) => client.post('/admins/schedules/schedule', data).then((r) => r.data),
  getSchedules: (query = '') => client.get('/admins/schedules/schedule' + (query ? '?' + query : '')).then((r) => r.data),
  cancelSchedule: (id) => client.put('/admins/schedules/schedule/' + id).then((r) => r.data),
};
