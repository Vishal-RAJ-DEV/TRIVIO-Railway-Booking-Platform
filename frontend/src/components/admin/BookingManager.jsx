import { seatLabel } from '../../utils/coaches';
import { Link } from 'react-router-dom';
import { Action, BookingRow, Directory, Pending, useRecord } from './StaffPanel';
import JourneyTimes from '../booking/JourneyTimes';
import { formatCurrency, formatDateTime } from '../../utils/format';

export default function BookingManager({ id }) {
  const record = useRecord(id && 'bookings/' + id);
  if (!id) return <Directory resource="bookings" title="Booking lookup">{row => <BookingRow row={row} />}</Directory>;
  const booking = record.data;
  if (!booking) return <Pending record={record} />;
  const events = [
    { label: 'Booking created', createdAt: booking.createdAt },
    ...booking.sagaLog.map(row => ({ label: row.step + ' · ' + row.status, createdAt: row.createdAt })),
    ...(booking.payment?.events || []).map(row => ({ label: row.action, createdAt: row.createdAt })),
    { label: booking.status, createdAt: booking.updatedAt },
  ].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return <div className="space-y-4 break-words">
    <div className="card space-y-3">
      <Link to="/admin/bookings" className="underline">← Booking lookup</Link>
      <BookingRow row={booking} />
      <Link className="inline-block underline" to={'/admin/users/' + booking.userId}>View account</Link>
      <JourneyTimes journey={booking.journey} />
      <p>Seats · {booking.seats.map(s => '#' + seatLabel(s) + ' ' + s.seatType).join(', ')}</p>
      <p>Payment · {booking.payment?.status || 'No order'}</p>
      {booking.payment?.refunds.map((refund, i) => <p key={i}>Refund · {formatCurrency(refund.amount)} · {refund.status}</p>)}
    </div>
    <div className="card">
      <h2 className="text-lg font-bold mb-4">Booking timeline</h2>
      <ol className="border-l-2 border-orange-200 pl-4 space-y-4">
        {events.map((event, i) => <li key={i}><strong className="text-sm">{event.label.replaceAll('_', ' ')}</strong>
          <p className="text-sm text-gray-600">{formatDateTime(event.createdAt)}</p></li>)}
      </ol>
    </div>
    <div className="card space-y-4">
      <h2 className="text-lg font-bold">Support notes</h2>
      {booking.notes.map(note => <div className="border-b pb-3" key={note.id}>
        <p>{note.reason}</p><p className="text-xs text-gray-600">{formatDateTime(note.createdAt)} · {note.actorId}</p>
      </div>)}
      <Action label="Add support note" note path={'bookings/' + id + '/notes'} complete={record.reload} />
    </div>
  </div>;
}
