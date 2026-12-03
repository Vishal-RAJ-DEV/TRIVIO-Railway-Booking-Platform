import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useBookingStore } from '../store/booking.store';
import BookingSummary from '../components/booking/BookingSummary';
import PassengerList from '../components/booking/PassengerList';
import PaymentButton from '../components/booking/PaymentButton';

export default function BookingPage() {
  const navigate = useNavigate();
  const selectedTrain = useBookingStore((s) => s.selectedTrain);
  const selectedSeats = useBookingStore((s) => s.selectedSeats);
  const scheduleId = useBookingStore((s) => s.scheduleId);

  const seats = useMemo(() => Array.from(selectedSeats.values()), [selectedSeats]);
  const seatIds = useMemo(() => seats.map((s) => s.seatId), [seats]);
  const totalPrice = useMemo(() => seats.reduce((sum, s) => sum + (s.price || 0), 0), [seats]);

  const { register, handleSubmit, formState: { errors, isValid }, getValues } = useForm({
    mode: 'onChange',
  });

  useEffect(() => {
    if (seats.length === 0) {
      navigate('/search');
    }
  }, [seats.length, navigate]);

  if (seats.length === 0) return null;

  return (
    <div className="page-shell"><div className="page-container max-w-4xl py-9 md:py-12">
      <div className="mb-6"><span className="eyebrow">One more step</span><h1 className="section-heading mt-2">Complete your booking</h1><p className="mt-2 text-sm text-gray-500">Add passenger details and continue to secure payment.</p></div>

      <BookingSummary train={selectedTrain} seats={seats} totalPrice={totalPrice} />

      <div className="card mb-6">
        <form id="passenger-form" onSubmit={handleSubmit(() => {})}>
          <PassengerList seats={seats} register={register} errors={errors} />
        </form>
      </div>

      <PaymentButton
        passengers={getValues('passengers') || []}
        scheduleId={scheduleId}
        seatIds={seatIds}
        disabled={!isValid}
      />
    </div></div>
  );
}
