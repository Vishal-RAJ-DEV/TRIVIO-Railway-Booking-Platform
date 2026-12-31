import { Link } from 'react-router-dom';
import Badge from '../ui/Badge';
import { formatDate, formatCurrency } from '../../utils/format';

export default function BookingCard({ booking }) {
  const { journey } = booking;
  const url = '/bookings/' + booking.id;
  return <article className="card flex flex-wrap justify-between gap-3 break-words">
    <div className="min-w-0">
      <Badge status={booking.status} />
      {booking.pnr && <span className="ml-2 text-sm font-semibold">PNR {booking.pnr}</span>}
      <h3 className="text-lg font-semibold text-primary-900 mt-2"><Link to={url}>
        {journey ? journey.from.name + ' → ' + journey.to.name : booking.trainName}
      </Link></h3>
      <p className="text-sm my-1">{booking.trainNumber} · {booking.trainName}</p>
      <p className="text-sm text-gray-600">{journey
        ? new Date(journey.boardingAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST'
        : 'Origin date ' + formatDate(booking.departureDate)} · {booking.seatCount} seat{booking.seatCount !== 1 ? 's' : ''}</p>
    </div>
    <div className="flex flex-wrap items-center sm:items-end sm:flex-col gap-3">
      <strong>{formatCurrency(booking.totalAmount)}</strong>
      {booking.status === 'CONFIRMED' && <Link className="underline" to={url + '/ticket'}>Ticket</Link>}
      <Link className="underline" to={url}>Details &amp; payment</Link>
    </div>
  </article>;
}
