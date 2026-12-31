import { seatLabel } from '../utils/coaches';
import { Link, useParams } from 'react-router-dom';
import { useBookingPolling } from '../hooks/useBookingPolling';
import { useAuthStore } from '../store/auth.store';
import { formatCurrency, formatSeatType, formatDate } from '../utils/format';
import JourneyTimes from '../components/booking/JourneyTimes';

export default function TravelDocumentPage({ receipt = false }) {
  const { bookingId } = useParams();
  const { booking, error, loading, refresh } = useBookingPolling(bookingId);
  const hindi = useAuthStore(s => s.user?.language === 'hi');
  const label = (en, hi) => hindi ? hi : en;
  const payment = booking?.receipt;
  const available = receipt ? payment : booking?.status === 'CONFIRMED';
  return <div className="page-shell px-4 py-8">
    <style>{'@media print { header, footer, .document-controls { display:none !important } .card { box-shadow:none !important } }'}</style>
    <div className="mx-auto max-w-3xl">
      <div className="document-controls flex flex-wrap items-center justify-between gap-3 mb-6">
        <Link className="underline" to={'/bookings/' + bookingId}>← Booking details</Link>
        {available && !error && <button className="btn-primary" onClick={() => window.print()}>Print or save PDF</button>}
      </div>
      {loading ? <p>Loading…</p> : error ? <p role="alert">{error} <button className="underline" onClick={refresh}>Retry</button></p>
        : !available ? <p>This document is unavailable for this booking.</p> :
        <article lang={hindi ? 'hi' : 'en'} className="document-sheet overflow-hidden break-words">
          <div className="document-mast">
            <div><span className="document-brand">TRIVIO · {label('Booking record', 'बुकिंग विवरण')}</span>
              <h1 className="section-heading">{receipt ? label('Payment receipt', 'भुगतान रसीद') : label('Journey ticket', 'यात्रा टिकट')}</h1>
            </div>
            <strong>{booking.status.replaceAll('_', ' ')}</strong>
          </div>
          <div className="document-body">
          {booking.pnr && <p className="document-pnr">TRIVIO PNR {booking.pnr}</p>}
          <p className="mt-2 text-sm">{label('Reference', 'संदर्भ')} · {booking.id}</p>
          <p className="my-5 font-bold">{booking.trainNumber} · {booking.trainName}</p>
          {booking.journey ? <JourneyTimes journey={booking.journey} hindi={hindi} /> : <p>Origin date · {formatDate(booking.departureDate)}</p>}
          {receipt ? <>
            {booking.seats?.map(s => <p key={s.seatId}>{seatLabel(s)} {s.travelClass} {s.quota === 'SENIOR' && label('Senior', 'वरिष्ठ')} · {formatCurrency(s.price)}</p>)}
            {booking.changes?.map(row => <p key={row.passengerId} className="text-sm my-2">
              {label('Cancelled seat fare', 'रद्द सीट का किराया')} · {formatCurrency(row.amount)}
            </p>)}
            <p>{label('Payment', 'भुगतान')} · {payment.reference}</p>
            <p className="my-2 font-semibold">{booking.paymentStatus.replaceAll('_', ' ')}</p>
            {payment.refunds.map((refund, index) => <p key={index} className="border-t py-3">
              {label('Refund', 'धनवापसी')} · {formatCurrency(refund.amount)} · {refund.status} · {formatDate(refund.createdAt)}
            </p>)}
          </> : booking.passengers.map(person => {
            const seat = booking.seats.find(row => row.seatId === person.seatId);
            return <div key={person.id} className="document-row flex flex-wrap justify-between gap-2 border-t py-4">
              <span><strong>{person.name}</strong> · {person.age} · {person.gender}</span>
              <span>{label('Seat', 'सीट')} {seat ? '#' + seatLabel(seat) + (seat.travelClass ? ' (' + seat.travelClass + ')' : '') + ' · ' + formatSeatType(seat.seatType) : '—'}</span>
            </div>;
          })}
          <div className="document-total">
            <span>{receipt ? label('Original payment', 'मूल भुगतान') : label('Total fare', 'कुल किराया')}</span>
            <span>{formatCurrency(receipt ? payment.amount : booking.totalAmount)}</span>
          </div>
          <p className="mt-6 text-xs text-gray-600">{label('Development booking · Not valid for travel', 'परीक्षण बुकिंग · यात्रा के लिए मान्य नहीं')}</p>
          </div>
        </article>}
    </div>
  </div>;
}
