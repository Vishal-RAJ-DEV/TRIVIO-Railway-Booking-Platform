import SeatTile from './SeatTile';

const pattern = ['LOWER', 'MIDDLE', 'UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];

export default function SeatGrid({ seats, selectedSeats, onToggleSeat }) {
  if (!seats.length) return <p className="py-6">No berths match this selection.</p>;

  const tile = seat => <SeatTile key={seat.seatId} seat={seat}
    isSelected={selectedSeats.has(seat.seatId)} onToggle={onToggleSeat} />;

  // Only group contiguous rows whose berth types match the demo fixture.
  const grouped = seats.length % 8 === 0 && seats.every((seat, i) =>
    Number(seat.seatNumber) === i + 1 && seat.seatType === pattern[i % 8]);
  if (!grouped) return <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">{seats.map(tile)}</div>;

  return <div className="grid gap-4 md:grid-cols-2">
    {Array.from({ length: seats.length / 8 }, (_, i) => (
      <fieldset key={i} className="rounded-xl border p-3 min-w-0">
        <legend className="px-2 text-sm font-bold">Bay {i + 1}</legend>
        <div className="grid grid-cols-3 gap-2">{seats.slice(i * 8, i * 8 + 6).map(tile)}</div>
        <div className="mt-3 border-t border-dashed pt-3 grid grid-cols-2 gap-2">{seats.slice(i * 8 + 6, i * 8 + 8).map(tile)}</div>
      </fieldset>
    ))}
  </div>;
}
