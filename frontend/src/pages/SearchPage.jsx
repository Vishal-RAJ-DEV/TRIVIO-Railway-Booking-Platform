import { useSearchParams } from 'react-router-dom';
import SearchForm from '../components/search/SearchForm';
import TrainCard from '../components/search/TrainCard';
import SaveTravel from '../components/search/SaveTravel';
import { useDepartures } from '../hooks/useDepartures';
import { formatCurrency, formatSeatType } from '../utils/format';
import { SEAT_TYPES } from '../utils/constants';

const sorts = {
  departure: ['Earliest departure', t => Date.parse(t.from.boardingAt)],
  arrival: ['Earliest arrival', t => Date.parse(t.to.arrivalAt)],
  time: ['Shortest journey', t => t.duration],
  fare: ['Lowest fare', t => t.minFare ?? Infinity],
  seats: ['Most seats', t => -(t.available ?? -1)],
};

function daySummary(day) {
  if (!day.count) return 'No service';
  if (day.available == null) return 'Check later';
  return day.available ? day.available + ' seats' : 'Sold out';
}

function Results({ data, params, onChange, retry }) {
  const { date, sort, berth, period, available } = Object.fromEntries(params);
  const rank = Object.hasOwn(sorts, sort) ? sorts[sort][1] : sorts.departure[1];
  const trains = data.trains.filter(train =>
    (!params.get('trainNumber') || train.trainNumber === params.get('trainNumber')) &&
    (!available || train.available > 0) &&
    (!period || Math.floor(Number(train.from.departure.slice(0, 2)) / 6) === Number(period)) &&
    (!berth || train.berths.some(row => row.seatType === berth && row.available > 0))
  ).sort((a, b) => rank(a) - rank(b));

  return <>
    <nav className="service-week" aria-label="Boarding dates">
      {data.days.map(day => <button key={day.date} aria-pressed={date === day.date} onClick={() => onChange({ date: day.date })}>
        <strong>{new Date(day.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</strong>
        <span>{daySummary(day)}</span>
        {day.minFare != null && <span>From {formatCurrency(day.minFare)}</span>}
      </button>)}
    </nav>
    <div className="flex flex-wrap items-center gap-4">
      <SaveTravel details={{ kind: 'SEARCH', from: params.get('from'), to: params.get('to'), sort, berth, period, available }} />
      {params.get('trainNumber') && <button className="underline text-sm" onClick={() => onChange({ trainNumber: '' })}>
        Train {params.get('trainNumber')} · Show all trains
      </button>}
    </div>
    <div className="trip-controls">
      <label>Sort by<select value={sort || 'departure'} onChange={e => onChange({ sort: e.target.value })}>
        {Object.entries(sorts).map(([key, [title]]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>Departing (IST)<select value={period || ''} onChange={e => onChange({ period: e.target.value })}>
        <option value="">Any time</option>
        {['00–06', '06–12', '12–18', '18–24'].map((label, index) => <option key={label} value={index}>{label}</option>)}
      </select></label>
      <label>Available berth<select value={berth || ''} onChange={e => onChange({ berth: e.target.value })}>
        <option value="">Any type</option>
        {SEAT_TYPES.map(type => <option key={type} value={type}>{formatSeatType(type)}</option>)}
      </select></label>
      <label><input type="checkbox" checked={!!available} onChange={e => onChange({ available: e.target.checked ? '1' : '' })} /> Seats available</label>
      <button className="underline" onClick={() => onChange({ trainNumber: '', berth: '', period: '', available: '', sort: '' })}>Reset</button>
    </div>
    {data.days.some(day => day.available == null) && <p role="alert">Some seat counts are unavailable. <button className="underline" onClick={retry}>Retry availability</button></p>}
    <p role="status" className="font-semibold">{!data.trains.length ? 'No upcoming service for this route and date. Try another day.'
      : !trains.length ? 'No departures match these filters.' : trains.length + ' of ' + data.trains.length + ' departures'}</p>
    {trains.map(train => <TrainCard key={train.schedule.scheduleId} train={train} />)}
  </>;
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const { from, to, date } = Object.fromEntries(params);
  const { data, loading, error, retry } = useDepartures({ from, to, date });

  function change(values) {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    setParams(next);
  }

  return <div className="page-container py-10 space-y-6">
    <div><span className="eyebrow">Demo timetable · India</span>
      <h1 className="section-heading mt-2">{from && to ? from + ' → ' + to : 'Find a train'}</h1></div>
    <SearchForm key={[from, to, date].join('/')} from={from} to={to} date={date} />
    {loading && <p role="status">Checking departures and seats…</p>}
    {error && <p role="alert">{error} <button className="underline" onClick={retry}>Retry</button></p>}
    {data && <Results data={data} params={params} onChange={change} retry={retry} />}
  </div>;
}
