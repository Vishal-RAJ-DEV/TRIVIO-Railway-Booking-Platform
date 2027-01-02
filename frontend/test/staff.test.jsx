// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, configure } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AdminPage from '../src/pages/AdminPage';
import AdminRoute from '../src/router/AdminRoute';
import { adminApi } from '../src/api/admin.api';

configure({ asyncUtilTimeout: 5000 });

const user = { id: 'sample', firstName: 'Sample', lastName: 'User', email: 's***@example.invalid', role: 'PASSENGER' };
const empty = { items: [], page: 1, total: 0, totalPages: 0 };
const click = name => fireEvent.click(screen.getByRole('button', { name }));

function mount(path, permissions) {
  vi.spyOn(adminApi, 'checkAccess').mockResolvedValue({ role: 'TEST', permissions });
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<AdminRoute />}><Route path="/admin/:section?/:id?" element={<AdminPage />} /></Route>
  </Routes></MemoryRouter>);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('blocks a direct navigation outside staff scope before any data request', async () => {
  const read = vi.spyOn(adminApi, 'read');
  mount('/admin/refunds', ['users.read', 'bookings.read']);
  await screen.findByRole('alert');
  expect(read).not.toHaveBeenCalled();
  expect(screen.queryByText('Refunds')).toBeNull();
  expect(screen.queryByText('Diagnostics')).toBeNull();
});

it('displays gateway metrics only to administrators with audit permission', async () => {
  const read = vi.spyOn(adminApi, 'read').mockResolvedValue({
    uptime: 120, circuits: [{ service: 'booking-service', state: 'HALF_OPEN' }],
    routes: [{ route: 'GET /bookings/:id', requests: 12, errors: 2, throttled: 1, averageMs: 15, maxMs: 65 }],
    stations: { hits: 3, misses: 2, joined: 1, failures: 0 },
  });
  mount('/admin/diagnostics', ['audit.read']);
  await screen.findByText('HALF OPEN');
  expect(screen.getByText('GET /bookings/:id')).toBeTruthy();
  click('Refresh metrics');
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
});

it('keeps account interventions hidden from support', async () => {
  vi.spyOn(adminApi, 'read').mockImplementation(async path => path === 'users/sample' ? user : empty);
  mount('/admin/users/sample', ['users.read', 'bookings.read']);
  await screen.findByText('Sample User');
  expect(screen.queryByText('Suspend account')).toBeNull();
  expect(screen.queryByText('Staff role')).toBeNull();
});

it('requires an explicit reason and displays a failed intervention', async () => {
  vi.spyOn(adminApi, 'read').mockImplementation(async path => path === 'users/sample' ? user : empty);
  const act = vi.spyOn(adminApi, 'act').mockRejectedValue(new Error('Protected account'));
  mount('/admin/users/sample', ['users.read', 'users.manage']);
  await screen.findByText('Sample User');
  click('Suspend account');
  expect(act).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Reason for this action'), { target: { value: 'Test action' } });
  click('Confirm suspend account');
  await screen.findByText('Protected account');
  expect(act).toHaveBeenCalledWith('users/sample/suspend', { reason: 'Test action' });
});

it('previews inventory and affected trips without sending a cancellation', async () => {
  const cancel = vi.spyOn(adminApi, 'cancelSchedule');
  vi.spyOn(adminApi, 'getTrains').mockResolvedValue({ data: [] });
  vi.spyOn(adminApi, 'getSchedules').mockResolvedValue({ data: [
    { id: 'schedule', departureDate: '2027-01-01', status: 'ACTIVE', train: { trainNumber: '12196' } },
  ] });
  vi.spyOn(adminApi, 'read').mockResolvedValue({ inventory: null, impact: [
    { status: 'CONFIRMED', seats: 3, bookings: 2, amount: 1155 },
  ] });
  mount('/admin/schedules', ['railway.manage']);
  await screen.findByText('Review impact');
  click('Review impact');
  await screen.findByText(/affects 2 active bookings/);
  expect(cancel).not.toHaveBeenCalled();
  click('Close');
  await waitFor(() => expect(screen.queryByText('Confirm schedule cancellation')).toBeNull());
});

it('offers no retry for a completed refund', async () => {
  vi.spyOn(adminApi, 'read').mockImplementation(async path => path === 'summary'
    ? { failedRefunds: 0, pendingRefunds: 0, pendingEvents: 0 }
    : { ...empty, total: 1, items: [{ id: 'order', status: 'REFUNDED', bookingStatus: 'CANCELLED',
      refunds: [{ id: 'refund', status: 'COMPLETED', amount: 385 }] }] });
  mount('/admin/refunds', ['payments.read', 'refunds.retry']);
  await screen.findByText(/COMPLETED/);
  expect(screen.queryByText('Retry refund')).toBeNull();
});
