export const classNames = { SL: 'Sleeper', '3A': 'AC 3-tier', '2A': 'AC 2-tier' };

export function seatLabel(seat) {
  if (!seat) return '-';
  return seat.coachCode ? seat.coachCode + '-' + seat.berthNumber : String(seat.seatNumber);
}

export function groupCoaches(seats) {
  const groups = new Map();
  for (const seat of seats) {
    const { coachCode, travelClass, price, segmentStatus } = seat;
    if (!coachCode) continue;
    if (!groups.has(coachCode)) groups.set(coachCode, { coachCode, travelClass, price, available: 0, seats: [] });
    const group = groups.get(coachCode);
    group.seats.push(seat);
    if (segmentStatus === 'AVAILABLE') group.available++;
  }
  return [...groups.values()];
}
