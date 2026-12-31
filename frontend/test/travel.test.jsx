// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HelpPage, { Requests } from '../src/pages/HelpPage';
import SeatGrid from '../src/components/seats/SeatGrid';
import client from '../src/api/client';
import ChangeTrip from '../src/components/booking/ChangeTrip';
import { bookingApi } from '../src/api/booking.api';
import TravelHub from '../src/pages/TravelHub';
import { travelApi } from '../src/api/travel.api';
import { adminApi } from '../src/api/admin.api';
import { RepeatSchedule, PublishStatus, Activity } from '../src/components/admin/Operations';
import RunningStatus from '../src/components/booking/RunningStatus';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const click = text => fireEvent.click(screen.getByText(text));

it('links to an active seat offer, acknowledges it and hides expired payment prompts', async () => {
  const booking = { id: 'held', trainName: 'Demo', pnr: '1234567890', status: 'PAYMENT_PENDING',
    lockExpiresAt: new Date(Date.now() + 60000).toISOString() };
  const item = { id: 3, kind: 'SEAT_OFFER', createdAt: new Date().toISOString(), booking };
  vi.spyOn(travelApi, 'alerts').mockResolvedValueOnce({ unread: 1, items: [item] })
    .mockResolvedValue({ unread: 0, items: [{ ...item, readAt: 'read', booking: { ...booking, status: 'EXPIRED' } }] });
  const read = vi.spyOn(travelApi, 'read').mockResolvedValue({ count: 1 });
  render(<MemoryRouter><TravelHub /></MemoryRouter>);
  expect((await screen.findByText('Review and pay')).getAttribute('href')).toBe('/bookings/held');
  click('Mark as read');
  await screen.findByText('This offer is no longer active.');
  expect(read).toHaveBeenCalledWith(3);
  expect(screen.queryByText('Review and pay')).toBeNull();
});

it('removes the payment prompt at expiry without another request', async () => {
  vi.useFakeTimers();
  try {
    const booking = { id: 'held', trainName: 'Demo', status: 'PAYMENT_PENDING',
      lockExpiresAt: new Date(Date.now() + 5000).toISOString() };
    const alerts = vi.spyOn(travelApi, 'alerts').mockResolvedValue({ unread: 1,
      items: [{ id: 1, kind: 'SEAT_OFFER', createdAt: new Date().toISOString(), booking }] });
    await act(async () => { render(<MemoryRouter><TravelHub /></MemoryRouter>); });
    expect(screen.getByText('Review and pay')).toBeTruthy();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByText('Review and pay')).toBeNull();
    expect(alerts).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});

it('quotes a single seat, then requires explicit confirmation for a replacement', async () => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  const booking = { id: 'old', status: 'CONFIRMED', canChange: true, totalAmount: 300,
    scheduleId: 'first', journey: { from: { code: 'JP' }, to: { code: 'BTE' } },
    passengers: [{ id: 'a', name: 'Asha', seatId: '1' }, { id: 'b', name: 'Dev', seatId: '2' }],
    seats: [{ seatId: '1', seatNumber: 1, price: 100 }, { seatId: '2', seatNumber: 2, price: 200 }] };
  const partial = vi.spyOn(bookingApi, 'cancelPassenger').mockResolvedValue({});
  const cancel = vi.spyOn(bookingApi, 'cancel').mockResolvedValue({});
  vi.spyOn(bookingApi, 'byPnr').mockResolvedValue({ ...booking, scheduleId: 'second', id: 'other', pnr: '1234567890' });
  render(<MemoryRouter><ChangeTrip booking={booking} refresh={vi.fn()} /></MemoryRouter>);
  click(/Cancel Asha/);
  expect(screen.getByText(/Expected refund/).textContent).toContain('100');
  expect(partial).not.toHaveBeenCalled();
  click('Confirm passenger cancellation');
  await waitFor(() => expect(screen.queryByText('Confirm passenger cancellation')).toBeNull());
  expect(partial).toHaveBeenCalledWith('old', 'a');
  change('Confirmed replacement PNR', '1234567890');
  click('Review replacement');
  await screen.findByText('Cancel original trip');
  expect(cancel).not.toHaveBeenCalled();
  click('Cancel original trip');
  await waitFor(() => expect(cancel).toHaveBeenCalledWith('old', '1234567890'));
});

it('searches help and links to the correct workflow', () => {
  render(<MemoryRouter><HelpPage /></MemoryRouter>);
  change('Search help', 'password');
  expect(screen.getByText('Reset password').getAttribute('href')).toBe('/forgot-password');
  change('Search help', 'zzzz');
  expect(screen.getByRole('status').textContent).toMatch(/No answers/);
});

it('submits a passenger request and refreshes its private history', async () => {
  const message = 'Where can I see my receipt?';
  vi.spyOn(client, 'get').mockResolvedValueOnce({ data: { data: { items: [] } } })
    .mockResolvedValue({ data: { data: { items: [{ id: 'request', message, category: 'Booking', createdAt: new Date().toISOString() }] } } });
  const submit = vi.spyOn(client, 'post').mockResolvedValue({});
  render(<Requests />);
  await screen.findByText(/Your questions/);
  change('What happened?', message);
  click('Submit request');
  await screen.findByText('Booking · Open');
  expect(submit).toHaveBeenCalledWith('/users/user/help', { category: 'Booking', message });
});

it('selects a group in one available bay without crossing an occupied berth', () => {
  const types = ['LOWER', 'UPPER', 'LOWER', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];
  const seats = [...types, ...types].map((seatType, i) => ({ seatType, seatId: String(i),
    berthNumber: i + 1, coachCode: 'A1', travelClass: '2A', price: 450,
    segmentStatus: i > 0 && i < 6 ? 'UNAVAILABLE' : 'AVAILABLE' }));
  const toggle = vi.fn();
  render(<SeatGrid seats={seats} selectedSeats={new Map()} onToggleSeat={toggle} />);
  click('Select in bay 2');
  expect(toggle.mock.calls.map(([seat]) => seat.berthNumber)).toEqual([7, 8]);
});

it('opens a saved train for a new date and removes it', async () => {
  vi.spyOn(travelApi, 'saves').mockResolvedValue([{ id: 'item', kind: 'TRAIN',
    details: { trainNumber: '99007', from: 'NDLS', to: 'KOTA' } }]);
  const remove = vi.spyOn(travelApi, 'remove').mockResolvedValue({});
  render(<MemoryRouter><TravelHub saved /></MemoryRouter>);
  await screen.findByText('Check trains');
  change('Travel date', '2099-01-01');
  const link = screen.getByText('Check trains').getAttribute('href');
  expect(link).toContain('trainNumber=99007');
  expect(link).toContain('date=2099-01-01');
  click('Remove');
  await waitFor(() => expect(screen.queryByText('Check trains')).toBeNull());
  expect(remove).toHaveBeenCalledWith('item');
});

it('previews a batch and creates only missing departures after confirmation', async () => {
  const preview = vi.spyOn(adminApi, 'act').mockResolvedValue([
    { date: '2099-06-01', status: 'ACTIVE' }, { date: '2099-06-08', status: 'CANCELLED' },
    { date: '2099-06-15', status: 'NEW' },
  ]);
  const create = vi.spyOn(adminApi, 'createSchedule').mockResolvedValue({});
  render(<RepeatSchedule trains={[{ id: 'train', trainName: 'Demo', trainNumber: '123' }]} refresh={vi.fn()} />);
  click('Repeat a schedule by weekday');
  change('Train to repeat', 'train');
  change('First date', '2099-06-01');
  change('Last date', '2099-06-15');
  change('Reason for recurring departures', 'Weekly service');
  fireEvent.click(screen.getByLabelText('Mon'));
  click('Preview dates');
  await screen.findByText('Create 1 departure');
  expect(preview).toHaveBeenCalledWith('recurrence/train', { start: '2099-06-01', end: '2099-06-15', weekdays: [1] });
  expect(create).not.toHaveBeenCalled();
  click('Create 1 departure');
  await screen.findByText(/Existing dates were preserved/);
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith({ trainId: 'train', departureDate: '2099-06-15', reason: 'Weekly service' });
});

it('separates the private audit reason from the published staff report', async () => {
  const publish = vi.spyOn(adminApi, 'act').mockResolvedValue({});
  const refresh = vi.fn();
  render(<PublishStatus schedule={{ id: 'sample', train: { trainNumber: '123' }, departureDate: '2099-06-01' }}
    close={vi.fn()} refresh={refresh} />);
  change('Running status', 'DELAYED');
  change('Delay in minutes', '35');
  change('Public message', 'Late arrival');
  change('Internal reason', 'Platform check');
  click('Publish report');
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(publish).toHaveBeenCalledWith('running/sample', { delayMinutes: 35, runningState: 'DELAYED',
    publicNote: 'Late arrival', reason: 'Platform check' });
  vi.spyOn(travelApi, 'running').mockResolvedValue({ id: 'sample', status: 'ACTIVE', runningState: 'DELAYED',
    reportedAt: new Date().toISOString(), delayMinutes: 35, publicNote: 'Late arrival' });
  render(<RunningStatus scheduleId="sample" />);
  await screen.findByText(/DELAYED 35 min/);
  expect(screen.getByText(/TRIVIO Operations/)).toBeTruthy();
});

it('shows activity as daily counts with the current queue size', async () => {
  vi.spyOn(adminApi, 'read').mockResolvedValue({ waiting: 3, days: [
    { date: '2027-01-01', bookings: 8, confirmed: 5, cancelled: 1, seats: 9 },
  ] });
  render(<Activity />);
  await screen.findByText(/3 passengers waiting/);
  expect(screen.getByText('Confirmed seats')).toBeTruthy();
  expect(screen.getByText('9')).toBeTruthy();
});
