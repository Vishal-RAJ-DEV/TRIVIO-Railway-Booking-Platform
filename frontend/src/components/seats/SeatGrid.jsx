import { useState } from 'react';
import SeatTile from './SeatTile';

const pattern = ['LOWER', 'MIDDLE', 'UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];

export default function SeatGrid({ seats, filter, selectedSeats, onToggleSeat }) {
  const [groupSize, setGroupSize] = useState(2);
  const twoTier = seats[0]?.travelClass === '2A';
  const layout = twoTier ? pattern.filter(type => type !== 'MIDDLE') : pattern;
  const size = layout.length;
  const filtered = filter ? seats.filter(s => s.seatType === filter) : seats;
  if (!filtered.length) return <p className="py-6">No berths match this selection.</p>;

  const tile = seat => filter && seat.seatType !== filter
    ? <span key={seat.seatId} aria-hidden="true" className="rounded-xl bg-gray-50 border border-dashed" />
    : <SeatTile key={seat.seatId} seat={seat}
    isSelected={selectedSeats.has(seat.seatId)} onToggle={onToggleSeat} />;

  // Preserve physical positions when filtering. Irregular legacy rows use a simple list.
  const grouped = seats.length % size === 0 && seats.every((seat, i) =>
    Number(seat.berthNumber ?? seat.seatNumber) === i + 1 && seat.seatType === layout[i % size]);
  if (!grouped) return <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">{filtered.map(tile)}</div>;

  const bays = Array.from({ length: seats.length / size }, (_, index) =>
    seats.slice(index * size, (index + 1) * size).filter(s =>
      (!filter || filter === s.seatType) && (s.segmentStatus || s.status) === 'AVAILABLE'));
  const match = bays.findIndex(options => options.length >= groupSize);
  return <>
    <div className="bay-tools">
      <label>Travel together
        <select className="input-field" value={groupSize} onChange={e => setGroupSize(Number(e.target.value))}>
          {[2, 3, 4, 5, 6].map(count => <option value={count} key={count}>{count} people</option>)}
        </select>
      </label>
      <button className="btn-primary" disabled={match < 0 || !!selectedSeats.size}
        onClick={() => bays[match].slice(0, groupSize).forEach(onToggleSeat)}>
        {match < 0 ? 'No matching bay' : 'Select in bay ' + (match + 1)}
      </button>
      <span className="text-sm">{selectedSeats.size ? 'Clear your selection to pick a group.' : 'One bay, including side berths. Current filters apply.'}</span>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
    {Array.from({ length: seats.length / size }, (_, i) => (
      <fieldset key={i} className="berth-bay rounded-xl border p-3 min-w-0">
        <legend className="px-2 text-sm font-bold">Bay {i + 1} <span className="font-normal">· {bays[i].length} available</span></legend>
        <div className={twoTier ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>{seats.slice(i * size, (i + 1) * size - 2).map(tile)}</div>
        <div className="mt-3 border-t border-dashed pt-3 grid grid-cols-2 gap-2">{seats.slice((i + 1) * size - 2, (i + 1) * size).map(tile)}</div>
      </fieldset>
    ))}
  </div></>;
}
