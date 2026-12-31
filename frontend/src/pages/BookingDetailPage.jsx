import { seatLabel } from '../utils/coaches';
import { Link } from 'react-router-dom';
import ChangeTrip from '../components/booking/ChangeTrip';
import RunningStatus from '../components/booking/RunningStatus';
import JourneyTimes from '../components/booking/JourneyTimes';
import PaymentButton from '../components/booking/PaymentButton';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBookingPolling } from '../hooks/useBookingPolling';
import { bookingApi } from '../api/booking.api';
import { useToast } from '../components/ui/Toast';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import Spinner from '../components/ui/Spinner';
import BookingStatusPoller from '../components/booking/BookingStatusPoller';
import { formatDate, formatDateTime, formatCurrency, formatSeatType } from '../utils/format';

export default function BookingDetailPage() {
  const { bookingId } = useParams();
  const { booking, loading, error, refresh, paused, receivedAt } = useBookingPolling(bookingId);
  const [showCancel, setShowCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const showToast = useToast();

  const handleCancel = async () => {
    setCancelError('');
    setCancelling(true);
    try {
      const { data } = await bookingApi.cancel(bookingId);
      showToast(data.refundInitiated ? 'Cancelled. Refund requested.' : 'Cancelled. Check payment status for details.', 'success');
      setShowCancel(false);
      refresh();
    } catch (err) {
      setCancelError(err.message || 'Failed to cancel');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  }

  if (error && !booking) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div role="alert" className="bg-red-50 text-red-700 rounded-lg p-6 text-center">
          <p className="font-semibold">Error loading booking</p>
          <p className="text-sm mt-1">{error}</p><button className="underline" onClick={refresh}>Retry</button>
        </div>
      </div>
    );
  }

  if (!booking) return null;

  const canCancel = !error && ((booking.status === 'CONFIRMED' && booking.canChange !== false) ||
    (booking.status === 'PAYMENT_PENDING' && booking.paymentOrder && !sessionStorage.getItem('trivio.verifying.' + booking.id)));

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <p role="status" className="sr-only">Booking status {booking.status.replaceAll('_', ' ')}</p>
      <div className="flex flex-wrap gap-2 items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Booking Details</h1>
        <Badge status={booking.status} />
      </div>

      <JourneyTimes journey={booking.journey} />
      <RunningStatus scheduleId={booking.scheduleId} />
      <Link className="inline-block text-sm font-bold underline mb-4" to="/help?tab=support">Get help with a booking</Link>
      <div className="flex flex-wrap gap-3 mb-4">
        {booking.status === 'CONFIRMED' && <Link className="btn-primary" to={'/bookings/' + booking.id + '/ticket'}>View ticket</Link>}
        {booking.receipt && <Link className="btn-secondary" to={'/bookings/' + booking.id + '/receipt'}>View receipt</Link>}
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          {booking.paymentStatus && <p>Payment: {booking.paymentStatus.replaceAll('_', ' ')}</p>}
          {booking.refundStatus && <p role="status">Refund: {booking.refundStatus.replaceAll('_', ' ')}</p>}
          {paused && <p role="status">{error || 'Automatic updates paused.'} Last checked {new Date(receivedAt).toLocaleTimeString()}</p>}
        </div>
        <button className="font-bold underline" onClick={refresh}>Refresh status</button>
      </div>
      {!paused && <BookingStatusPoller status={booking.status} />}
      {!error && booking.status === 'PAYMENT_PENDING' &&
        <PaymentButton key={booking.id} booking={booking} receivedAt={receivedAt} refresh={refresh} />}

      {booking.status === 'CONFIRMED' && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3 mb-6">
          <span className="text-2xl">✓</span>
          <div>
            <p className="font-semibold text-green-800">Booking Confirmed!</p>
            <p className="text-sm text-green-700">Your tickets have been booked successfully</p>
          </div>
        </div>
      )}

      {booking.status === 'FAILED' && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
          <p className="font-semibold text-red-800">Booking Failed</p>
          {booking.failureReason && <p className="text-sm text-red-600 mt-1">{booking.failureReason}</p>}
        </div>
      )}

      {/* Train Info */}
      <div className="card mb-4">
        <h3 className="text-lg font-semibold text-primary-900 mb-1">{booking.trainName}</h3>
        <p className="text-sm text-gray-500 mb-3">#{booking.trainNumber} &middot; Train origin date {formatDate(booking.departureDate)}</p>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            {booking.pnr && <p className="font-bold mb-2">PNR {booking.pnr}</p>}
            <p className="text-gray-500">Booking ID</p>
            <p className="font-mono text-xs break-all">{booking.id}</p>
          </div>
          <div>
            <p className="text-gray-500">Booked on</p>
            <p>{formatDateTime(booking.createdAt)}</p>
          </div>
          <div>
            <p className="text-gray-500">Total Amount</p>
            <p className="font-bold text-primary-900">{formatCurrency(booking.totalAmount)}</p>
          </div>
          <div>
            <p className="text-gray-500">Seats</p>
            <p>{booking.seatCount}</p>
          </div>
        </div>
      </div>

      {/* Seats */}
      <div className="card mb-4">
        <h3 className="font-semibold mb-3">Seats</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 text-left text-gray-500">Seat #</th>
              <th className="py-2 text-left text-gray-500">Type</th>
              <th className="py-2 text-right text-gray-500">Price</th>
            </tr>
          </thead>
          <tbody>
            {booking.seats?.map((s) => (
              <tr key={s.seatId} className="border-b border-gray-50">
                <td className="py-2">{seatLabel(s)} {s.travelClass && <small>({s.travelClass})</small>}</td>
                <td className="py-2">{formatSeatType(s.seatType)}</td>
                <td className="py-2 text-right">{s.quota === 'SENIOR' && 'Senior (-10%) · '}{formatCurrency(s.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Passengers */}
      {booking.passengers && booking.passengers.length > 0 && (
        <div className="card mb-6">
          <h3 className="font-semibold mb-3">Passengers</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2 text-left text-gray-500">Seat</th>
                <th className="py-2 text-left text-gray-500">Name</th>
                <th className="py-2 text-left text-gray-500">Age</th>
                <th className="py-2 text-left text-gray-500">Gender</th>
              </tr>
            </thead>
            <tbody>
              {booking.passengers.map((p, i) => (
                <tr key={p.id || i} className="border-b border-gray-50">
                  <td className="py-2">Seat {seatLabel(booking.seats.find(s => s.seatId === p.seatId))}</td>
                  <td className="py-2 [overflow-wrap:anywhere]">{p.name}</td>
                  <td className="py-2">{p.age}</td>
                  <td className="py-2">{p.gender}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!error && <ChangeTrip key={'changes-' + booking.id} booking={booking} refresh={refresh} />}
      {booking.status === 'CONFIRMED' && booking.canChange === false && <p>Changes closed at boarding.</p>}
      {canCancel && (
        <Button variant="danger" onClick={() => { setCancelError(''); setShowCancel(true); }} className="w-full">
          Cancel Booking
        </Button>
      )}

      <Modal
        open={showCancel}
        onClose={() => setShowCancel(false)}
        title="Cancel Booking?"
        confirmText="Yes, Cancel"
        onConfirm={handleCancel}
        loading={cancelling}
        danger
      >
        Are you sure you want to cancel this booking? This action cannot be undone.
        {booking.cancellationQuote && <div className="bg-gray-50 p-3 mt-3 space-y-1">
          <p>Cancellation fee {formatCurrency(booking.cancellationQuote.fee)}</p>
          <p className="font-bold">Expected refund {formatCurrency(booking.cancellationQuote.refund)}</p>
          <p>{booking.cancellationQuote.policy === 'UNPAID' ? 'No payment collected.' :
            'Full fare eligible. Check refund status here after cancellation.'}</p>
        </div>}
        {cancelError && <p role="alert" className="text-red-700 mt-3">{cancelError}</p>}
      </Modal>
    </div>
  );
}
