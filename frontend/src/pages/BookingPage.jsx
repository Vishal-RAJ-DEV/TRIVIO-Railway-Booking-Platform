import { seatLabel } from '../utils/coaches';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useBookingStore } from '../store/booking.store';
import { useAuthStore } from '../store/auth.store';
import { bookingApi } from '../api/booking.api';
import BookingSummary from '../components/booking/BookingSummary';
import JourneyTimes from '../components/booking/JourneyTimes';
import PassengerList from '../components/booking/PassengerList';
import Button from '../components/ui/Button';
import { formatCurrency } from '../utils/format';

export default function BookingPage() {
  const navigate = useNavigate();
  const [createdBooking, setCreatedBooking] = useState(null);
  const { selectedTrain: train, scheduleId, selectedSeats, reset } = useBookingStore();
  const userId = useAuthStore(s => s.user.id);
  const seats = useMemo(() => Array.from(selectedSeats.values()), [selectedSeats]);
  const [senior, setSenior] = useState(false);
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const { register, setValue, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  // Commit the destination before clearing seats so the empty-selection guard cannot redirect a new hold.
  useEffect(() => {
    if (createdBooking) reset();
  }, [createdBooking, reset]);

  if (createdBooking) return <Navigate replace to={'/bookings/' + createdBooking} />;
  if (!seats.length || !train?.from || !train?.to) return <Navigate replace to="/bookings" />;
  const base = seats.reduce((sum, seat) => sum + seat.price, 0);
  const fares = seats.map((seat, index) => senior && review?.[index]?.age >= 60
    ? { ...seat, price: Math.round(seat.price * 90) / 100 } : seat);
  const total = fares.reduce((sum, seat) => sum + Math.round(seat.price * 100), 0) / 100;
  const submit = async ({ passengers }) => {
    setError('');
    if (!review) {
      setReview(passengers);
      return;
    }
    const seatIds = seats.map(s => s.seatId);
    const fromStationId = train.from.stationId;
    const toStationId = train.to.stationId;
    const scope = JSON.stringify([userId, scheduleId, fromStationId, toStationId, seatIds, senior]);
    try {
      // Preserve just an opaque retry key and selection IDs. Passenger data stays in memory.
      const saved = JSON.parse(sessionStorage.getItem('trivio.attempt'));
      const key = saved?.scope === scope ? saved.key : crypto.randomUUID();
      sessionStorage.setItem('trivio.attempt', JSON.stringify({ scope, key }));
      const { data } = await bookingApi.create({
        scheduleId, seatIds, ...(senior && { senior }), passengers: review, idempotencyKey: key, fromStationId, toStationId,
      });
      sessionStorage.removeItem('trivio.attempt');
      setCreatedBooking(data.bookingId);
    } catch (err) {
      setError(err.message || 'Check My Bookings before trying again.');
    }
  };

  return (
    <div className="page-shell"><div className="page-container max-w-4xl py-9 md:py-12">
      <span className="eyebrow">Seats / Travelers / Review</span>
      <h1 className="section-heading mb-6">{review ? 'Review your journey' : 'Passenger details'}</h1>
      <JourneyTimes journey={train} />
      {train.trainNumber === '99007' && review && <div className="card mb-4 space-y-2">
        <label className="font-bold flex gap-3 items-center"><input type="checkbox" checked={senior}
          onChange={e => setSenior(e.target.checked)} disabled={isSubmitting || !review.some(p => p.age >= 60)} />
          Use senior quota for passengers aged 60+</label>
        <p className="text-sm">Demo policy · 10% off based on declared age. Four concessions per departure, subject to availability at checkout. All other fares are General.</p>
      </div>}
      <BookingSummary train={train} seats={fares} totalPrice={total} />
      {review && <p className="mb-4 text-sm">Base fare {formatCurrency(base)} · Discount {formatCurrency(base - total)} · Full refund before boarding. No cancellation fee.</p>}
      <form onSubmit={handleSubmit(submit)}>
        <div className="card mb-5" hidden={!!review}>
          <PassengerList setValue={setValue} seats={seats} register={register} errors={errors} />
        </div>
        {review && (
          <div className="card mb-5">
            {review.map((p, index) => (
              <p key={seats[index].seatId} className="py-2">Seat {seatLabel(seats[index])} &middot; {p.name} &middot; {p.age} &middot; {p.gender}</p>
            ))}
            <button type="button" disabled={isSubmitting} className="my-3 underline" onClick={() => setReview(null)}>Edit passengers</button>
            <p className="text-sm text-gray-600">Continue to request a temporary hold. Your ticket is confirmed only after payment and seat confirmation.</p>
          </div>
        )}
        {error && <div className="mb-4" role="alert">{error} <button type="button" className="underline" onClick={() => navigate('/bookings')}>My bookings</button> <button type="button" className="underline" onClick={() => navigate(-1)}>Check seats</button></div>}
        <Button type="submit" loading={isSubmitting} disabled={isSubmitting} className="w-full">
          {review ? 'Hold seats and continue to payment - ' + formatCurrency(total) : 'Review journey'}
        </Button>
      </form>
    </div></div>
  );
}
