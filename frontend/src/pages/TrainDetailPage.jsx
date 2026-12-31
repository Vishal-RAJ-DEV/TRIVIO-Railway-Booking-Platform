import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import RunningStatus from '../components/booking/RunningStatus';
import TrainCard from '../components/search/TrainCard';
import { useDepartures } from '../hooks/useDepartures';
import { formatDate } from '../utils/format';

export default function TrainDetailPage() {
  const { state } = useLocation();
  const { trainId } = useParams();
  const [params] = useSearchParams();
  const { schedule, from, to, date } = Object.fromEntries(params);
  const { data, loading, error, retry } = useDepartures({ from, to, date });
  const train = data?.trains.find(item => item.trainId === trainId && item.schedule.scheduleId === schedule);

  return <div className="page-container py-10 space-y-5">
    <Link className="underline" to={state?.results ? '/search' + state.results : '/search?' + new URLSearchParams({ from, to, date })}>← All departures</Link>
    <h1 className="section-heading">Train timetable</h1>
    <RunningStatus scheduleId={schedule} />
    {loading ? <p role="status">Checking service…</p> : error ? <p role="alert">{error} <button className="underline" onClick={retry}>Retry</button></p>
      : !train ? <p>This departure is no longer available. Choose another service.</p>
      : <>
        <TrainCard train={train} detail />
        {train.available == null && <button className="btn-secondary" onClick={retry}>Retry availability</button>}
        <section className="card">
          <h2 className="font-bold text-lg">Full route · {train.route.length} stops</h2>
          <p className="text-sm text-gray-600">Leaves the origin on {formatDate(train.schedule.departureDate)} · Times in IST</p>
          <ol className="timetable">
            {train.route.map(stop => {
              const onRoute = stop.sequenceNumber >= train.from.sequenceNumber && stop.sequenceNumber <= train.to.sequenceNumber;
              return <li key={stop.stationId} className={onRoute ? 'on-route' : ''}>
                <div><strong>{stop.name} ({stop.code})</strong>
                  {from === stop.code && ' · Board here'}{to === stop.code && ' · Get off here'}
                  <p>{stop.distanceFromOrigin} km from origin</p></div>
                <div>{stop.arrival && <p>Arrives {stop.arrival} · Day {stop.arrivalDay + 1}</p>}
                  {stop.departure && <p>Departs {stop.departure} · Day {stop.departureDay + 1}</p>}</div>
              </li>;
            })}
          </ol>
        </section>
      </>}
  </div>;
}
