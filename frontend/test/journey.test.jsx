// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from '../src/components/ui/Toast';
import TrainCard from '../src/components/search/TrainCard';
import LoginPage from '../src/pages/LoginPage';
import SeatSelectionPage from '../src/pages/SeatSelectionPage';
import BookingPage from '../src/pages/BookingPage';
import BookingDetailPage from '../src/pages/BookingDetailPage';
import ProtectedRoute from '../src/router/ProtectedRoute';
import { useAuthStore } from '../src/store/auth.store';
import { authApi } from '../src/api/auth.api';
import { inventoryApi } from '../src/api/inventory.api';
import { bookingApi } from '../src/api/booking.api';
import { travelApi } from '../src/api/travel.api';
import { accountApi } from '../src/api/account.api';
import * as checkout from '../src/utils/razorpay';

vi.mock('../src/components/auth/GoogleSignInButton', () => ({ default: () => null }));

const train = {
  trainId: 'train', date: '2027-01-01', available: 1, minFare: 385, duration: 180, berths: [], trainName: 'Intercity', trainNumber: '12196',
  schedule: { scheduleId: 'trip', departureDate: '2027-01-01', status: 'ACTIVE' },
  from: { stationId: 'a', name: 'Jaipur', code: 'JP', sequenceNumber: 2 },
  to: { stationId: 'b', name: 'Bharatpur', code: 'BTE', sequenceNumber: 5 },
};
const journey = {
  ...train, ...train.schedule, boardingAt: '2027-01-01T11:20:00Z', arrivalAt: '2027-01-01T14:20:00Z',
};
const seat = { seatId: 's', seatType: 'LOWER', seatNumber: 1, price: 385, segmentStatus: 'AVAILABLE', status: 'AVAILABLE' };
const booking = {
  ...journey, journey, id: 'reservation', status: 'PAYMENT_PENDING', totalAmount: 385, seatCount: 1,
  passengers: [], seats: [seat], createdAt: journey.boardingAt, paymentStatus: 'CREATED',
  serverTime: '2027-01-01T07:00:00Z', lockExpiresAt: '2027-01-01T07:10:00Z',
  paymentOrder: { gatewayOrderId: 'order', amount: 385, currency: 'INR', keyId: 'test' },
};
function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}
function mount(path) {
  return render(<ToastProvider><MemoryRouter initialEntries={[path]}>
    <Location />
    <Routes>
      <Route path="/" element={<TrainCard train={train} />} />
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/seats/:scheduleId" element={<SeatSelectionPage />} />
        <Route path="/booking" element={<BookingPage />} />
        <Route path="/bookings/:bookingId" element={<BookingDetailPage />} />
      </Route>
    </Routes>
  </MemoryRouter></ToastProvider>);
}

it('keeps a guest segment through login and reload, reviews edits, retries and resumes one order', async () => {
  useAuthStore.getState().logout();
  vi.spyOn(travelApi, 'running').mockImplementation(async id => ({ id, status: 'ACTIVE' }));
  vi.spyOn(accountApi, 'passengers').mockResolvedValue([{ id: 'saved', name: 'Initial', age: 32, gender: 'OTHER' }]);
  vi.spyOn(authApi, 'login').mockResolvedValue({ loggedInUser: { id: 'demo' } });
  vi.spyOn(bookingApi, 'journey').mockResolvedValue(journey);
  vi.spyOn(inventoryApi, 'getAvailability').mockResolvedValue({ data: { totalSeats: 1, status: 'ACTIVE' } });
  vi.spyOn(inventoryApi, 'getSeats').mockResolvedValue({ data: { seats: [seat] } });
  const create = vi.spyOn(bookingApi, 'create').mockRejectedValueOnce(new Error('Network timeout'))
    .mockResolvedValue({ data: { bookingId: booking.id } });
  vi.spyOn(bookingApi, 'getById').mockResolvedValue({ data: booking });
  vi.spyOn(checkout, 'loadRazorpayScript').mockResolvedValue(true);
  const open = vi.spyOn(checkout, 'openRazorpayCheckout').mockImplementation(options => options.onDismiss());
  const change = (element, value) => fireEvent.change(element, { target: { value } });
  const click = async name => fireEvent.click(await screen.findByRole('button', { name }));
  mount('/');
  await click(/Choose seats/);
  const email = await screen.findByPlaceholderText('you@example.com');
  change(email, 'demo@example.invalid');
  change(screen.getByPlaceholderText('Enter your password'), 'local-test');
  fireEvent.submit(email.closest('form'));
  await screen.findByText('Choose your seats');
  const path = screen.getByTestId('location').textContent;
  expect(path).toBe('/seats/trip?from=a&to=b&date=2027-01-01');
  cleanup();
  mount(path);
  await click(/#1/);
  expect(inventoryApi.getSeats).toHaveBeenLastCalledWith('trip', { fromSeq: 2, toSeq: 5 });
  await click(/Proceed to Booking/);
  const name = screen.getByPlaceholderText('Enter name');
  change(await screen.findByLabelText(/Saved passenger for seat/), 'saved');
  expect(name.value).toBe('Initial');
  expect(screen.getByRole('spinbutton').value).toBe('32');
  await click(/Review journey/);
  await click(/Edit passengers/);
  change(name, 'Final name');
  await click(/Review journey/);
  await click(/Hold seats/);
  await screen.findByText(/Network timeout/);
  await click(/Hold seats/);
  await click(/Continue to pay/);
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(create.mock.calls[0][0].idempotencyKey).toEqual(create.mock.calls[1][0].idempotencyKey);
  expect(create.mock.calls[1][0].passengers[0].name).toBe('Final name');
  expect(open.mock.calls[0][0].amount).toBe(38500);
  await screen.findByText(/Checkout closed/);
  expect(create).toHaveBeenCalledTimes(2);
  cleanup();
}, 30000);
