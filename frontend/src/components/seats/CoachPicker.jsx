import { classNames } from '../../utils/coaches';
import { formatCurrency } from '../../utils/format';

export default function CoachPicker({ coaches, active, selectedSeats, onChange }) {
  return <section className="mb-6">
    <h2 className="font-bold text-lg mb-3">Choose a coach</h2>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {coaches.map(coach => {
        const count = coach.seats.filter(seat => selectedSeats.has(seat.seatId)).length;
        const current = coach === active;
        return <button key={coach.coachCode} type="button" onClick={() => onChange(coach.coachCode)}
          aria-pressed={current} className={'p-4 text-left border rounded-xl ' + (current
            ? 'bg-primary-900 text-white' : 'bg-white text-primary-900 hover:border-primary-600')}>
          <span className="flex flex-wrap justify-between gap-1 font-bold">
            <span>{coach.coachCode} · {classNames[coach.travelClass]}</span>
            <span>{formatCurrency(coach.price)}</span>
          </span>
          <span className="block mt-2 text-sm">{coach.available ? coach.available + ' available' : 'Sold out'}
            {count > 0 && ' · ' + count + ' selected'}</span>
        </button>;
      })}
    </div>
    <p role="status" className="mt-3 text-sm">Coach {active.coachCode} · {active.seats.length} berths · Fare per passenger</p>
  </section>;
}
