import client from './client';

const data = response => response.data.data;

export const travelApi = {
  alerts: params => client.get('/bookings/alerts', { params }).then(data),
  read: id => client.put('/bookings/alerts/' + id + '/read').then(data),
  saves: () => client.get('/users/user/travel-saves').then(data),
  save: input => client.post('/users/user/travel-saves', input).then(data),
  remove: id => client.delete('/users/user/travel-saves/' + id).then(data),
  running: id => client.get('/search/running/' + encodeURIComponent(id)).then(data),
};
