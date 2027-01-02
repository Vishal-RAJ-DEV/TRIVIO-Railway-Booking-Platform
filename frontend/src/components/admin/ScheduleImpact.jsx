import { useEffect, useRef, useState } from 'react';
import { Pending, useRecord } from './StaffPanel';
import { adminApi } from '../../api/admin.api';
import Button from '../ui/Button';
import { formatCurrency, formatDate } from '../../utils/format';

export default function ScheduleImpact({ schedule, close, complete }) {
  const panel = useRef(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: 'nearest' }); }, [schedule.id]);
  const record = useRecord('schedules/' + schedule.id + '/impact');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { inventory, impact = [] } = record.data || {};
  const affected = impact.filter(row => ['CONFIRMED', 'PAYMENT_PENDING', 'SEATS_HELD', 'CONFIRMING', 'PENDING'].includes(row.status))
    .reduce((total, row) => total + row.bookings, 0);
  async function cancel(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi.cancelSchedule(schedule.id, { reason: new FormData(event.currentTarget).get('reason'), affected });
      complete();
    } catch (err) { setError(err.message); record.reload(); }
    finally { setBusy(false); }
  }
  return <section ref={panel} className="my-4 rounded-xl border bg-gray-50 p-4 space-y-3">
    <button className="float-right underline" onClick={close}>Close</button>
    <h3 className="font-bold">{schedule.train?.trainNumber} · {formatDate(schedule.departureDate)}</h3>
    {!record.data ? <Pending record={record} /> : <>
      <p>{inventory ? 'Inventory · ' + inventory.status + ' · ' + inventory.totalSeats + ' seats · ' + inventory.available + ' available'
        : 'Inventory unavailable. Check synchronization before proceeding.'}</p>
      {inventory && inventory.status !== schedule.status && <p role="alert">Inventory status differs from the schedule.</p>}
      {impact.map(row => <p key={row.status}>{row.status} · {row.bookings} bookings · {row.seats} seats · {formatCurrency(row.amount)}</p>)}
      {schedule.status === 'ACTIVE' && <form onSubmit={cancel} className="space-y-3">
        <p>Cancelling this departure affects {affected} active bookings. Confirmed trips will enter refund processing.</p>
        <label className="block">Cancellation reason<input required minLength={3} maxLength={500} name="reason" className="input-field" /></label>
        <label className="flex gap-2"><input type="checkbox" required />I reviewed the departure and affected bookings.</label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <Button variant="danger" loading={busy}>Confirm schedule cancellation</Button>
      </form>}
    </>}
  </section>;
}
