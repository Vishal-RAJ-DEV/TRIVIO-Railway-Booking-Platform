import SaveTravel from './SaveTravel';
import { classNames } from '../../utils/coaches';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { formatSeatType, formatCurrency, formatDate } from '../../utils/format';

export default function TrainCard({ train, detail = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const { schedule, from, to, available, minFare, duration, dayChange, date } = train;
  const query = new URLSearchParams({ from: from.code, to: to.code, date, schedule: schedule.scheduleId });

  function choose(travelClass) {
    const params = new URLSearchParams({
      from: from.stationId, to: to.stationId, date: schedule.departureDate.slice(0, 10),
    });
    if (travelClass) params.set('class', travelClass);
    const path = '/seats/' + schedule.scheduleId + '?' + params;
    navigate(isAuthenticated ? path : '/login?redirect=' + encodeURIComponent(path));
  }

  return <article className="train-card">
    <div className="flex flex-wrap justify-between gap-3 items-center">
      <div><p className="eyebrow">Train {train.trainNumber} · {formatDate(date)}</p>
        <h2 className="train-name mt-1">{train.trainName}</h2></div>
      <SaveTravel details={{ kind: 'TRAIN', from: from.code, to: to.code, trainNumber: train.trainNumber }} />
      {!detail && <Link className="underline font-bold text-sm" state={{ results: location.search }} to={'/trains/' + train.trainId + '?' + query}>View timetable →</Link>}
    </div>
    <div className="train-route-times">
      <div><p className="train-time">{from.departure}</p><p className="train-station">{from.name} · {from.code}</p></div>
      <div className="text-center text-xs font-bold text-gray-600">
        {Math.floor(duration / 60)}h {duration % 60}m
        <div className="train-route-line my-2" />{train.distance} km
      </div>
      <div className="text-right"><p className="train-time">{to.arrival}
        {!!dayChange && <sup className="text-xs text-accent-700"> +{dayChange}d</sup>}</p>
        <p className="train-station">{to.name} · {to.code}</p></div>
    </div>
    <div className="flex flex-wrap gap-2 my-4">
      {train.classes?.length ? train.classes.map(row => <button key={row.travelClass}
        className="rounded-xl border bg-cream-100 p-3 text-left hover:border-primary-600 disabled:opacity-60"
        onClick={() => choose(row.travelClass)}>
        <span className="font-bold">{classNames[row.travelClass]} ({row.travelClass})</span>
        <span className="block text-sm mt-1">{row.available ? row.available + ' available - ' + formatCurrency(row.minFare) : 'Sold out - join waitlist'}</span>
      </button>) : train.berths.map(row => <span key={row.seatType} className="bg-cream-100 rounded-lg px-3 py-2 text-xs">
        {formatSeatType(row.seatType)} <b>{row.available}</b>{row.minFare != null && ' · ' + formatCurrency(row.minFare)}
      </span>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4 font-bold">
      {available == null ? 'Seat counts unavailable' : available === 0 ? 'Sold out' :
        <span className="text-green-800">{available} available · from {formatCurrency(minFare)} per seat</span>}
      <button disabled={available == null} className="btn-primary" onClick={() => choose()}>{available === 0 ? 'Join waitlist' : 'Choose seats'} →</button>
    </div>
  </article>;
}
