import { bookingApi } from '../api/booking.api';
import { useAuthStore } from '../store/auth.store';
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { inventoryApi } from '../api/inventory.api';
import { useBookingStore } from '../store/booking.store';
import { useToast } from '../components/ui/Toast';
import { JoinStandby } from '../components/bookings/Standby';
import AvailabilitySummary from '../components/seats/AvailabilitySummary';
import SeatFilters from '../components/seats/SeatFilters';
import { groupCoaches } from '../utils/coaches';
import CoachPicker from '../components/seats/CoachPicker';
import SeatGrid from '../components/seats/SeatGrid';
import SeatLegend from '../components/seats/SeatLegend';
import SelectionSummary from '../components/seats/SelectionSummary';
import Spinner from '../components/ui/Spinner';
import { MAX_SEATS_PER_BOOKING } from '../utils/constants';

export default function SeatSelectionPage() {
  const { scheduleId } = useParams();
  const navigate = useNavigate();
  const showToast = useToast();
  const selectedTrain = useBookingStore((s) => s.selectedTrain);
  const selectedSeats = useBookingStore((s) => s.selectedSeats);
  const toggleSeat = useBookingStore((s) => s.toggleSeat);
  const setSelectedTrain = useBookingStore((s) => s.setSelectedTrain);
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const from = params.get('from');
  const to = params.get('to');
  const date = params.get('date');

  const [availability, setAvailability] = useState(null);
  const [seats, setSeats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [coachCode, setCoachCode] = useState('');
  const [filter, setFilter] = useState(() => useAuthStore.getState().user?.preferredBerth || null);

  useEffect(() => {
    let active = true;
    async function fetchData() {
      setLoading(true);
      setError('');
      try {
        if (!from || !to || !date) throw new Error('Choose your boarding station, destination and date again.');
        const journey = await bookingApi.journey(scheduleId, from, to);
        if (journey.departureDate.slice(0, 10) !== date) throw new Error('Travel date changed. Please search again.');
        const [availability, response] = await Promise.all([
          inventoryApi.getAvailability(scheduleId),
          inventoryApi.getSeats(scheduleId, { fromSeq: journey.from.sequenceNumber, toSeq: journey.to.sequenceNumber }),
        ]);
        if (!active) return;
        const rows = response.data.seats.sort((a, b) => a.seatNumber - b.seatNumber);
        if (availability.data.status !== 'ACTIVE' || rows.some(row => !row.segmentStatus)) {
          throw new Error('Journey availability could not be verified.');
        }
        const count = rows.filter(row => row.segmentStatus === 'AVAILABLE').length;
        setSelectedTrain(journey, scheduleId, rows);
        setSeats(rows);
        setAvailability({ available: count, totalSeats: rows.length });
      } catch (err) {
        if (active) setError(err.message || 'Unable to check availability');
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchData();
    return () => { active = false; };
  }, [scheduleId, from, to, date, retry, setSelectedTrain]);

  const handleToggleSeat = (seat) => {
    const result = toggleSeat(seat);
    if (result === false) {
      showToast(`Maximum ${MAX_SEATS_PER_BOOKING} seats can be selected`, 'warning');
    }
  };

  if (error) return (
    <section className="page-container py-12">
      <p role="alert" className="mb-4">{error}</p>
      <button className="mr-6 underline" onClick={() => setRetry(n => n + 1)}>Retry</button>
      <button className="underline" onClick={() => navigate('/search')}>Find trains</button>
    </section>
  );

  const coaches = groupCoaches(seats);
  const requested = coaches.filter(c => c.travelClass === params.get('class'));
  const coach = coaches.find(c => c.coachCode === coachCode) || requested.find(c => c.available)
    || requested[0] || coaches.find(c => c.available) || coaches[0];
  const visible = coach?.seats || seats;
  const activeFilter = visible.some(s => s.seatType === filter) ? filter : null;

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="page-shell"><div className="page-container py-9 pb-52 md:py-12 md:pb-32">
      <div className="mb-6"><span className="eyebrow">Your next step</span><h1 className="section-heading mt-2">Choose your seats</h1><p className="mt-2 text-sm text-gray-500">{selectedTrain?.trainName || "Your selected train"} · {selectedTrain?.from?.name} to {selectedTrain?.to?.name}. Seats are held after review.</p></div>
      <AvailabilitySummary availability={availability} train={selectedTrain} onRefresh={() => setRetry(n => n + 1)} />

      {coach && <CoachPicker coaches={coaches} active={coach} selectedSeats={selectedSeats} onChange={setCoachCode} />}
      <JoinStandby key={coach?.travelClass || scheduleId} journey={selectedTrain} scheduleId={scheduleId}
        seats={seats.filter(s => s.travelClass === coach?.travelClass || (!s.travelClass && !coach))} />
      <div className="card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
          <h3 className="text-lg font-semibold">Select Seats</h3>
          <SeatLegend />
        </div>

        <SeatFilters types={coach && [...new Set(visible.map(s => s.seatType))]} activeFilter={activeFilter} onChange={setFilter} />
        <SeatGrid key={coach?.coachCode || scheduleId} seats={visible} filter={activeFilter} selectedSeats={selectedSeats} onToggleSeat={handleToggleSeat} />
      </div>

      <SelectionSummary />
    </div></div>
  );
}
