// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AccountPage from '../src/pages/AccountPage';
import MyBookingsPage from '../src/pages/MyBookingsPage';
import TravelDocumentPage from '../src/pages/TravelDocumentPage';
import ForgotPasswordPage from '../src/pages/ForgotPasswordPage';
import { accountApi } from '../src/api/account.api';
import { bookingApi } from '../src/api/booking.api';
import { useAuthStore } from '../src/store/auth.store';
import { useBookingStore } from '../src/store/booking.store';

const user = { id: 'owner', firstName: 'Local', lastName: 'Tester', email: 'local@example.invalid', emailVerified: true };
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = name => fireEvent.click(screen.getByRole('button', { name }));

it('adds, updates and removes a saved passenger only after confirmation', async () => {
  useAuthStore.getState().setUser(user);
  vi.spyOn(accountApi, 'passengers').mockResolvedValue([]);
  const save = vi.spyOn(accountApi, 'save').mockImplementation(async (_, fields) => ({ ...fields, id: 'saved' }));
  const remove = vi.spyOn(accountApi, 'remove').mockResolvedValue({});
  render(<MemoryRouter initialEntries={['/account/passengers']}><Routes>
    <Route path="/account/:section" element={<AccountPage />} />
  </Routes></MemoryRouter>);
  await screen.findByText('Add passenger');
  click('Add passenger');
  change('Full name', 'Initial Passenger');
  change('Age', '45');
  change('Gender', 'OTHER');
  click('Save passenger');
  await screen.findByText('Initial Passenger');
  click('Edit');
  change('Full name', 'Edited Passenger');
  click('Save passenger');
  await screen.findByText('Edited Passenger');
  expect(save).toHaveBeenLastCalledWith('saved', { name: 'Edited Passenger', age: 45, gender: 'OTHER' });
  click('Remove');
  expect(remove).not.toHaveBeenCalled();
  click('Confirm removal');
  await screen.findByText('Passenger removed.');
  expect(remove).toHaveBeenCalledWith('saved');
});

it('applies station search and upcoming filters together', async () => {
  vi.spyOn(bookingApi, 'standby').mockResolvedValue([]);
  const list = vi.spyOn(bookingApi, 'list').mockResolvedValue({ data: { bookings: [] } });
  render(<MemoryRouter><MyBookingsPage /></MemoryRouter>);
  change('Search bookings', 'JP');
  change('Boarding time', 'upcoming');
  click('Search trips');
  await waitFor(() => expect(list).toHaveBeenLastCalledWith('', 1, 10, 'upcoming', 'JP'));
});
afterEach(() => {
  cleanup();
  useAuthStore.getState().logout();
  vi.restoreAllMocks();
});

it('updates names without sending the verified email and clears private state on account change', async () => {
  useAuthStore.getState().setUser(user);
  const update = vi.spyOn(accountApi, 'update').mockResolvedValue({ user: { ...user, firstName: 'Updated' } });
  render(<MemoryRouter initialEntries={['/account/profile']}><Routes>
    <Route path="/account/:section" element={<AccountPage />} />
  </Routes></MemoryRouter>);
  expect(screen.getByLabelText('Verified email').readOnly).toBe(true);
  change('First name', 'Updated');
  click('Save changes');
  await screen.findByText('Changes saved.');
  expect(update).toHaveBeenCalledWith({ firstName: 'Updated', lastName: 'Tester' });
  expect(screen.getByText('Updated Tester')).toBeTruthy();
  cleanup();
  sessionStorage.setItem('trivio.verifying.x', '1');
  useBookingStore.setState({ passengers: [{ name: 'Former user' }] });
  useAuthStore.getState().setUser({ id: 'other' });
  expect(useBookingStore.getState().passengers).toEqual([]);
  expect(sessionStorage.getItem('trivio.verifying.x')).toBeNull();
});

it('uses the booking snapshot for seat assignment and renders only confirmed tickets', async () => {
  useAuthStore.getState().setUser(user);
  const data = { id: 'trip', status: 'CONFIRMED', passengers: [{ id: 'p', name: 'Original', seatId: 'second' }],
    seats: [{ seatId: 'first', seatNumber: 1 }, { seatId: 'second', seatNumber: 5, seatType: 'LOWER' }] };
  const get = vi.spyOn(bookingApi, 'getById').mockResolvedValue({ data });
  const mount = () => render(<MemoryRouter><TravelDocumentPage /></MemoryRouter>);
  mount();
  await screen.findByText('Original');
  expect(screen.getByText(/Seat #5/)).toBeTruthy();
  cleanup();
  get.mockResolvedValue({ data: { ...data, status: 'CANCELLED' } });
  mount();
  await screen.findByText(/unavailable/);
  expect(screen.queryByText('Original')).toBeNull();
});

it('shows a printable payment receipt and refund status for a cancelled journey', async () => {
  vi.spyOn(bookingApi, 'getById').mockResolvedValue({ data: {
    id: 'trip', status: 'CANCELLED', paymentStatus: 'REFUNDED', refundStatus: 'COMPLETED',
    receipt: { reference: 'receipt-1', amount: 385, refunds: [{ status: 'COMPLETED', amount: 385 }] },
  } });
  render(<MemoryRouter><TravelDocumentPage receipt /></MemoryRouter>);
  await screen.findByText(/receipt-1/);
  expect(screen.getByText(/COMPLETED/)).toBeTruthy();
  expect(screen.getByText('Print or save PDF')).toBeTruthy();
});

it('requests a password reset and submits just the new password and challenge code', async () => {
  vi.spyOn(accountApi, 'request').mockResolvedValue({});
  const reset = vi.spyOn(accountApi, 'reset').mockResolvedValue({});
  render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>);
  change('Account email', user.email);
  click('Send verification code');
  await screen.findByText('Check your email');
  change('Verification code', '123456');
  change(/New password/, 'temporary-password');
  click('Reset password');
  await waitFor(() => expect(reset).toHaveBeenCalledWith({ otp: '123456', password: 'temporary-password' }));
  await screen.findByText('Password updated');
});
