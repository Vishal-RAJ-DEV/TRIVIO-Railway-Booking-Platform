// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BookingTools, JoinStandby } from '../src/components/bookings/Standby';
import { bookingApi } from '../src/api/booking.api';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const journey = { trainName: 'Demo', from: { name: 'Delhi', stationId: 'a' },
  to: { name: 'Kota', stationId: 'b' }, boardingAt: '2027-01-01T10:00:00Z' };
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('joins the selected sold-out class without charging or sending seat IDs', async () => {
  const join = vi.spyOn(bookingApi, 'joinStandby').mockResolvedValue({});
  const form = seats => <MemoryRouter><JoinStandby scheduleId="demo" journey={journey} seats={seats} /></MemoryRouter>;
  const seat = { travelClass: 'SL', price: 185, segmentStatus: 'UNAVAILABLE' };
  const { rerender } = render(form([seat, { ...seat, segmentStatus: 'AVAILABLE' }]));
  expect(screen.queryByText('Join waitlist')).toBeNull();
  rerender(form([seat]));
  fill('Passenger name', 'Sample');
  fill('Age', '40');
  fill('Gender', 'OTHER');
  fireEvent.click(screen.getByText('Join waitlist'));
  await waitFor(() => expect(join).toHaveBeenCalledWith({ scheduleId: 'demo', travelClass: 'SL', price: 185,
    passenger: { name: 'Sample', age: 40, gender: 'OTHER' }, fromStationId: 'a', toStationId: 'b' }));
});

it('refreshes the queue and presents a time-limited offer', async () => {
  const row = { id: 'entry', journey, travelClass: 'SL', rank: 1, status: 'RAC' };
  vi.spyOn(bookingApi, 'standby').mockResolvedValueOnce([row]).mockResolvedValue([{ ...row,
    offer: { id: 'held', pnr: '1000000001', lockExpiresAt: '2027-01-01T09:00:00Z' } }]);
  render(<MemoryRouter><BookingTools /></MemoryRouter>);
  await screen.findByText(/RAC priority/);
  fireEvent.click(screen.getByText('Refresh queue'));
  expect((await screen.findByRole('link')).getAttribute('href')).toBe('/bookings/held');
  expect(screen.queryByText('Leave queue')).toBeNull();
});

it('only navigates to a booking after a successful PNR lookup', async () => {
  vi.spyOn(bookingApi, 'standby').mockResolvedValue([]);
  vi.spyOn(bookingApi, 'byPnr').mockRejectedValueOnce(new Error('Booking not found')).mockResolvedValue({ id: 'own' });
  render(<MemoryRouter><Routes><Route path="/" element={<BookingTools />} />
    <Route path="/bookings/own" element={<p>Owner booking</p>} /></Routes></MemoryRouter>);
  fill('Check your TRIVIO PNR', '1000000001');
  fireEvent.click(screen.getByText('Check status'));
  await screen.findByText('Booking not found');
  fill('Check your TRIVIO PNR', '1000000002');
  fireEvent.click(screen.getByText('Check status'));
  await screen.findByText('Owner booking');
});
