import { useNavigate } from 'react-router-dom';
import { useBookingStore } from '../../store/booking.store';
import { useAuthStore } from '../../store/auth.store';
import { formatSeatType } from '../../utils/format';
import Button from '../ui/Button';

export default function TrainCard({ train }) {
  const navigate = useNavigate();
  const setSelectedTrain = useBookingStore((s) => s.setSelectedTrain);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const schedule = train.schedule;
  const seatSummary = train.seatSummary || {};

  const handleCheckAvailability = () => {
    if (!schedule?.scheduleId) return;
    if (!isAuthenticated) {
      navigate('/login?redirect=' + encodeURIComponent('/seats/' + schedule.scheduleId));
      return;
    }
    setSelectedTrain(train, schedule.scheduleId);
    navigate('/seats/' + schedule.scheduleId);
  };

  return (
    <article className="train-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[0.68rem] font-extrabold uppercase tracking-[0.12em] text-accent-600">TRIVIO · Train service</span>
          <h3 className="train-name mt-1">{train.trainName}</h3>
          <p className="mt-1 text-xs text-gray-400">Train No. {train.trainNumber}</p>
        </div>
        {schedule?.status === 'CANCELLED' ? (
          <span className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600">Cancelled</span>
        ) : schedule ? (
          <span className="rounded-full bg-success-50 px-3 py-1.5 text-xs font-bold text-success-700">Schedule available</span>
        ) : (
          <span className="rounded-full bg-cream-100 px-3 py-1.5 text-xs font-bold text-gray-500">No date-specific schedule</span>
        )}
      </div>

      <div className="train-route-times">
        <div><p className="train-time">{train.from?.departure || '—'}</p><p className="train-station mt-1">{train.from?.name || train.from?.code || 'Origin'}</p></div>
        <div className="text-center">
          <p className="mb-2 text-[0.65rem] font-bold text-gray-400">DIRECT ROUTE</p>
          <div className="train-route-line" />
          <p className="mt-2 text-[0.65rem] font-semibold text-gray-400">Journey</p>
        </div>
        <div className="text-right"><p className="train-time">{train.to?.arrival || '—'}</p><p className="train-station mt-1">{train.to?.name || train.to?.code || 'Destination'}</p></div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-cream-200 pt-4">
        <div className="flex flex-wrap gap-2">
          {Object.entries(seatSummary).filter(([key]) => key !== 'total').map(([type, count]) => (
            count > 0 && <span key={type} className="seat-chip">{formatSeatType(type)} · {count}</span>
          ))}
          {!Object.values(seatSummary).some((value) => typeof value === 'number' && value > 0) && <span className="text-xs text-gray-400">Seat counts update with availability</span>}
        </div>
        {schedule && schedule.status !== 'CANCELLED' ? (
          <Button onClick={handleCheckAvailability} variant="accent">Choose seats <span aria-hidden="true">→</span></Button>
        ) : (
          <span className="text-xs font-semibold text-gray-400">Select a travel date with an active schedule</span>
        )}
      </div>
    </article>
  );
}
