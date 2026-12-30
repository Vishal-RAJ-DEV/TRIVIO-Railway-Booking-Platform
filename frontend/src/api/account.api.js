import client from './client';

const base = '/users/user';
const data = response => response.data.data;

export const accountApi = {
  update: fields => client.put(base + '/profile', fields).then(data),
  passengers: () => client.get(base + '/passengers').then(data),
  save: (id, fields) => (id ? client.put(base + '/passengers/' + id, fields)
    : client.post(base + '/passengers', fields)).then(data),
  remove: id => client.delete(base + '/passengers/' + id),
  security: () => client.get(base + '/security').then(data),
  revoke: id => client.delete(base + '/sessions/' + id),
  password: fields => client.put(base + '/password', fields),
  request: email => client.post('/users/auth/forgot-password', { email }),
  reset: fields => client.post('/users/auth/reset-password', fields),
};
