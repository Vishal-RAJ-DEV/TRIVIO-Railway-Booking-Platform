// @vitest-environment jsdom
import { it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useBookingStore } from '../src/store/booking.store';
import SeatSelectionPage from '../src/pages/SeatSelectionPage';
import TrainManager from '../src/components/admin/TrainManager';
import { ToastProvider } from '../src/components/ui/Toast';
import { inventoryApi } from '../src/api/inventory.api';
import { bookingApi } from '../src/api/booking.api';
import { adminApi } from '../src/api/admin.api';
import { seatLabel } from '../src/utils/coaches';

afterEach(() => { cleanup(); vi.restoreAllMocks(); useBookingStore.getState().reset(); });

const button = name => screen.getByRole('button', { name });

it('opens the requested class and preserves distinct seat identities when switching coaches', async () => {
  vi.spyOn(bookingApi, 'journey').mockResolvedValue({
    departureDate: '2027-01-01', from: { stationId: 'a', sequenceNumber: 1 }, to: { stationId: 'b', sequenceNumber: 2 },
  });
  const seats = ['B1', 'A1'].map((coachCode, i) => ({
    coachCode, travelClass: i ? '2A' : '3A', seatId: coachCode, price: i ? 1850 : 1250,
    seatType: 'LOWER', segmentStatus: 'AVAILABLE', seatNumber: i + 1, berthNumber: 1,
  }));
  vi.spyOn(inventoryApi, 'getAvailability').mockResolvedValue({ data: { status: 'ACTIVE' } });
  vi.spyOn(inventoryApi, 'getSeats').mockResolvedValue({ data: { seats } });
  render(<MemoryRouter initialEntries={['/seats/train?from=a&to=b&date=2027-01-01&class=2A']}>
    <Routes><Route path="/seats/:scheduleId" element={<SeatSelectionPage />} /></Routes>
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /#A1-1/ }));
  fireEvent.click(button(/B1.*AC 3-tier/));
  fireEvent.click(button(/#B1-1/));
  expect([...useBookingStore.getState().selectedSeats.values()].map(seatLabel)).toEqual(['A1-1', 'B1-1']);
  expect(screen.getByText(/3,100/)).toBeTruthy();
  expect(seatLabel({ seatNumber: 7 })).toBe('7');
});

it('submits coach definitions without client-generated seat rows', async () => {
  vi.spyOn(adminApi, 'getTrains').mockResolvedValue({ data: [] });
  const create = vi.spyOn(adminApi, 'createTrain').mockResolvedValue({});
  render(<MemoryRouter><ToastProvider><TrainManager /></ToastProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole('checkbox'));
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill('Train Number', '99008');
  fill('Train Name', 'Fixture');
  fill('Coach code', 's1');
  fill('Fare (INR)', '550');
  fill('Reason for adding this train', 'Create fixture');
  fireEvent.click(button('Create Train'));
  await screen.findByText('Train created!');
  expect(create).toHaveBeenCalledWith({
    trainNumber: '99008', trainName: 'Fixture', coachName: 'S1', reason: 'Create fixture',
    coaches: [{ coachCode: 'S1', travelClass: 'SL', price: 550, bays: 9 }],
  });
});
