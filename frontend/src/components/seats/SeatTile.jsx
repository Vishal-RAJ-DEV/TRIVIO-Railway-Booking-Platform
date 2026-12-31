import { seatLabel } from '../../utils/coaches';
import { formatSeatType, formatCurrency } from '../../utils/format';

const STATUS_STYLES = {
  AVAILABLE: 'bg-success-50 border-success-500 hover:bg-success-100 cursor-pointer text-primary-900',
  LOCKED: 'bg-amber-50 border-amber-300 cursor-not-allowed opacity-65',
  BOOKED: 'bg-gray-100 border-gray-300 cursor-not-allowed opacity-65',
  CANCELLED: 'bg-gray-50 border-gray-200 cursor-not-allowed opacity-40',
  SELECTED: 'bg-accent-700 border-accent-700 text-white cursor-pointer ring-2 ring-accent-200 shadow-sm',
};

export default function SeatTile({ seat, isSelected, onToggle }) {
  const effectiveStatus = seat.segmentStatus
    ? (seat.segmentStatus === 'AVAILABLE' ? 'AVAILABLE' : 'BOOKED')
    : seat.status;
  const status = isSelected ? 'SELECTED' : effectiveStatus;
  const canSelect = effectiveStatus === 'AVAILABLE';

  return (
    <button
      type="button"
      onClick={() => canSelect && onToggle(seat)}
      disabled={!canSelect && !isSelected}
      className={'min-w-0 [overflow-wrap:anywhere] rounded-xl border-2 py-2 px-0.5 text-center transition-all hover:-translate-y-0.5 ' + (STATUS_STYLES[status] || STATUS_STYLES.CANCELLED)}
      title={'Seat #' + seatLabel(seat) + ' - ' + formatSeatType(seat.seatType) + ' - ' + formatCurrency(seat.price)}
      aria-label={'#' + seatLabel(seat) + ' ' + formatSeatType(seat.seatType) + ' ' + formatCurrency(seat.price) + (canSelect ? '' : ' unavailable')}
      aria-pressed={isSelected}
    >
      <p className="text-sm font-extrabold">#{seatLabel(seat)}</p>
      <p className={'text-[10px] ' + (isSelected ? 'text-orange-50' : 'text-gray-500')}>{formatSeatType(seat.seatType)}</p>
      <p className="text-xs font-bold">{formatCurrency(seat.price)}</p>
    </button>
  );
}
