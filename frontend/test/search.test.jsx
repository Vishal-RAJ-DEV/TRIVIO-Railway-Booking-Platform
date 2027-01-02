// @vitest-environment jsdom
import { travelApi } from '../src/api/travel.api';
import { it, afterEach, expect, vi } from 'vitest';
import { screen, render, cleanup, fireEvent, configure } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import SearchPage from '../src/pages/SearchPage';
import TrainDetailPage from '../src/pages/TrainDetailPage';
import { searchApi } from '../src/api/search.api';
import { useBookingStore } from '../src/store/booking.store';

configure({ asyncUtilTimeout: 5000 });

const date = '2030-01-01';
const tomorrow = '2030-01-02';
const from = { stationId: 'a', name: 'Delhi', code: 'NDLS', departure: '16:55', sequenceNumber: 1,
  boardingAt: date + 'T11:25Z', departureDay: 0, distanceFromOrigin: 0 };
const to = { stationId: 'b', name: 'Mumbai', code: 'MMCT', arrival: '08:35', sequenceNumber: 2,
  arrivalAt: tomorrow + 'T03:05Z', arrivalDay: 1, distanceFromOrigin: 1384 };
const trip = { trainId: 'express', trainName: 'Express', trainNumber: '12952', date, from, to, route: [from, to],
  schedule: { scheduleId: 'first', departureDate: date }, dayChange: 1, duration: 940,
  available: 2, minFare: 400, berths: [{ seatType: 'LOWER', available: 2, minFare: 400 }] };
const days = [{ date, count: 2, available: 4, minFare: 300 }, { date: tomorrow, count: 0 }];
const second = { ...trip, trainName: 'Budget', minFare: 300, schedule: { ...trip.schedule, scheduleId: 'second' } };

function Harness() {
  const navigate = useNavigate();
  const location = useLocation();
  return <>
    <button onClick={() => navigate(-1)}>Back</button><output>{location.search}</output>
    <Routes>
      <Route path="/search" element={<SearchPage />} />
      <Route path="/trains/:trainId" element={<TrainDetailPage />} />
    </Routes>
  </>;
}
function mount() {
  render(<MemoryRouter initialEntries={['/search?from=NDLS&to=MMCT&date=' + date]}><Harness /></MemoryRouter>);
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); useBookingStore.getState().reset(); });

it('restores a copied search, date and sort with Back and shows the overnight route', async () => {
  vi.spyOn(travelApi, 'running').mockImplementation(async id => ({ id, status: 'ACTIVE' }));
  vi.spyOn(searchApi, 'departures').mockImplementation(async query => ({
    data: { days, trains: query.date === date ? [trip, second] : [] },
  }));
  mount();
  await screen.findByText('Express');
  fireEvent.click(screen.getByRole('button', { name: /No service/ }));
  await screen.findByText(/No upcoming service/);
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'fare' } });
  expect(screen.getByText(/sort=fare/)).toBeTruthy();
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByLabelText('Sort by').value).toBe('departure');
  fireEvent.click(screen.getByText('Back'));
  await screen.findByText('Express');
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'fare' } });
  expect(screen.getAllByRole('heading', { level: 2 })[0].textContent).toBe('Budget');
  fireEvent.click(screen.getAllByRole('link', { name: /View timetable/ })[1]);
  expect(await screen.findByText(/Arrives 08:35 · Day 2/)).toBeTruthy();
  fireEvent.click(screen.getByText(/All departures/));
  await screen.findByText('Budget');
  expect(screen.getByLabelText('Sort by').value).toBe('fare');
});

it('distinguishes downtime from unknown inventory and sold out', async () => {
  vi.spyOn(searchApi, 'departures').mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ data: { days: [{ date, count: 1, available: null }], trains: [{ ...trip, available: null }] } })
    .mockResolvedValueOnce({ data: { days: [{ date, count: 1, available: 0 }], trains: [{ ...trip, available: 0 }] } });
  mount();
  await screen.findByText(/temporarily unavailable/);
  fireEvent.click(screen.getByText('Retry'));
  const retry = await screen.findByText('Retry availability');
  expect(screen.getByRole('button', { name: /Choose seats/ }).disabled).toBe(true);
  fireEvent.click(retry);
  await screen.findAllByText('Sold out');
  expect(screen.getByRole('button', { name: /Join waitlist/ }).disabled).toBe(false);
});

it('swaps stations and replaces the old station code after a keyboard selection', async () => {
  vi.spyOn(searchApi, 'departures').mockResolvedValue({ data: { days, trains: [] } });
  vi.spyOn(searchApi, 'autocomplete').mockResolvedValue({ data: [{ name: 'Jaipur', code: 'JP' }] });
  mount();
  fireEvent.click(screen.getByLabelText('Swap stations'));
  const start = screen.getByLabelText('From');
  expect(start.value).toBe('MMCT');
  fireEvent.change(start, { target: { value: 'Jai' } });
  await screen.findByRole('option', { name: /Jaipur/ });
  fireEvent.keyDown(start, { key: 'ArrowDown' });
  fireEvent.keyDown(start, { key: 'Enter' });
  fireEvent.click(screen.getByRole('button', { name: /Search trains/ }));
  expect(await screen.findByText(/from=JP&to=NDLS/)).toBeTruthy();
});

it('combines fare and seat count filters and clears both', async () => {
  vi.spyOn(searchApi, 'departures').mockResolvedValue({ data: { days, trains: [trip, { ...second, minFare: 800, available: 4 }] } });
  render(<MemoryRouter initialEntries={['/search?from=NDLS&to=MMCT&date=' + date]}><Harness /></MemoryRouter>);
  await screen.findByText('Express');
  fireEvent.change(screen.getByLabelText('Starting fare up to'), { target: { value: '500' } });
  expect(screen.queryByText('Budget')).toBeNull();
  fireEvent.change(screen.getByLabelText('Minimum free seats'), { target: { value: '3' } });
  expect(screen.getByText(/No departures match/)).toBeTruthy();
  fireEvent.click(screen.getByText('Reset'));
  expect(screen.getByText('Budget')).toBeTruthy();
});

it('refresh keeps only seats still available on the same segment', () => {
  const store = useBookingStore.getState();
  store.setSelectedTrain(trip, 'first');
  const seats = ['1', '2'].map(seatId => ({ seatId, segmentStatus: 'AVAILABLE' }));
  seats.forEach(store.toggleSeat);
  store.setSelectedTrain(trip, 'first', [seats[0], { ...seats[1], segmentStatus: 'UNAVAILABLE' }]);
  expect([...useBookingStore.getState().selectedSeats.keys()]).toEqual(['1']);
  store.setSelectedTrain({ ...trip, from: { stationId: 'c' } }, 'first', seats);
  expect(useBookingStore.getState().selectedSeats.size).toBe(0);
});
