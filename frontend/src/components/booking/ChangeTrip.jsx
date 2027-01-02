import { useState } from 'react';
import { Link } from 'react-router-dom';
import { bookingApi } from '../../api/booking.api';
import { railwayDate } from '../search/SearchForm';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { seatLabel } from '../../utils/coaches';
import Modal from '../ui/Modal';

export default function ChangeTrip({ booking, refresh }) {
  const [selection, setSelection] = useState(null);
  const [date, setDate] = useState(railwayDate(1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pnr, setPnr] = useState('');
  const journey = booking.journey;
  const active = booking.status === 'CONFIRMED' && booking.canChange;
  const reviewing = selection?.replacement;
  const seat = booking.seats?.find(s => s.seatId === selection?.seatId);

  async function check(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const replacement = await bookingApi.byPnr(pnr);
      if (replacement.status !== 'CONFIRMED' || replacement.id === booking.id ||
          replacement.scheduleId === booking.scheduleId || replacement.fromStationId !== booking.fromStationId ||
          replacement.toStationId !== booking.toStationId) {
        throw new Error('Choose a confirmed replacement for this route on another departure.');
      }
      setSelection({ replacement });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      if (reviewing) await bookingApi.cancel(booking.id, reviewing.pnr);
      else await bookingApi.cancelPassenger(booking.id, selection.id);
      setSelection(null);
      refresh();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <>
    {booking.changes?.length > 0 && <section className="card mb-5 space-y-2">
      <h3 className="font-bold">Cancelled passengers</h3>
      {booking.changes.map(row => <p key={row.passengerId}>
        {row.name} · {formatCurrency(row.amount)} · {row.requested ? 'Refund requested. Check the receipt for progress.' :
          row.attempts >= 5 ? 'Needs support review' : 'Cancellation recorded. Refund request pending.'}
      </p>)}
    </section>}
    {active && journey && <section className="card mb-5 space-y-4">
      <h3 className="font-bold">Change this trip</h3>
      <p className="text-sm">Before boarding, you can cancel for the full fare paid. There is no cancellation fee.</p>
      {booking.passengers.length > 1 && <details>
        <summary className="font-semibold cursor-pointer">Cancel one passenger</summary>
        {booking.passengers.map(p => <button key={p.id} className="btn-secondary my-2 mr-2 break-words"
          onClick={() => { setError(''); setSelection(p); }}>Cancel {p.name} · {seatLabel(booking.seats.find(s => s.seatId === p.seatId))}</button>)}
      </details>}
      <details>
        <summary className="font-semibold cursor-pointer">Reschedule trip</summary>
        <p className="text-sm my-3">Book and pay for a different departure with the same passengers first. Both tickets stay valid until you return here and cancel this original booking.</p>
        <label>New boarding date<input type="date" className="input-field mb-3" min={railwayDate()}
          value={date} onChange={e => setDate(e.target.value)} /></label>
        {date >= railwayDate() && <Link className="btn-secondary" to={'/search?' + new URLSearchParams({
          from: journey.from.code, to: journey.to.code, date,
        })}>Find replacement trains</Link>}
        <form className="mt-4" onSubmit={check}>
          <label>Confirmed replacement PNR<input className="input-field mb-3" required pattern="[0-9]{10}"
            inputMode="numeric" value={pnr} onChange={e => setPnr(e.target.value)} /></label>
          <button className="btn-primary" disabled={busy}>Review replacement</button>
        </form>
      </details>
      {error && !selection && <p role="alert">{error}</p>}
      <Modal open={!!selection} onClose={() => setSelection(null)} loading={busy} onConfirm={confirm}
        title={reviewing ? 'Cancel original trip?' : 'Cancel one passenger?'}
        confirmText={reviewing ? 'Cancel original trip' : 'Confirm passenger cancellation'}>
        {reviewing ? <p>Keep PNR {reviewing.pnr} · {reviewing.trainName} · {formatDateTime(reviewing.journey?.boardingAt)}.
          Cancel everyone on original PNR {booking.pnr}.</p> :
          <p>Cancel {selection?.name} only. All other passengers keep their seats and PNR.</p>}
        <p className="font-bold mt-3">Expected refund {formatCurrency(reviewing ? booking.totalAmount : seat?.price || 0)}</p>
        <p>No cancellation fee. This cannot be undone.</p>
        {error && <p role="alert">{error}</p>}
      </Modal>
    </section>}
  </>;
}
