import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { travelApi } from '../api/travel.api';
import { railwayDate } from '../components/search/SearchForm';
import { formatDateTime } from '../utils/format';

const labels = { SEAT_OFFER: 'A berth was offered', CONFIRMED: 'Booking confirmed', CANCELLED: 'Booking cancelled',
  EXPIRED: 'Hold expired', FAILED: 'Booking failed' };

function Inbox() {
  const [page, setPage] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const before = history.at(-1);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let active = true;
    let timer;
    async function load() {
      try {
        const result = await travelApi.alerts({ before });
        if (!active) return;
        setPage(result);
        setNow(Date.now());
        setError('');
      } catch (err) { if (active) setError(err.message); }
      if (active && !before) timer = setTimeout(load, 30000);
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, [before, version]);

  useEffect(() => {
    const expiry = Math.min(...(page?.items ?? [])
      .filter(item => item.kind === 'SEAT_OFFER' && item.booking.status === 'PAYMENT_PENDING')
      .map(item => Date.parse(item.booking.lockExpiresAt))
      .filter(time => time > now));
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, expiry - Date.now()));
    return () => clearTimeout(timer);
  }, [page, now]);

  async function read(id) {
    setBusy(true);
    try {
      await travelApi.read(id);
      window.dispatchEvent(new Event('inbox-changed'));
      setVersion(v => v + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4">
    <div className="flex justify-between gap-3 items-center flex-wrap">
      <h2 className="text-lg font-bold">{page ? page.unread + ' unread' : 'Loading notifications…'}</h2>
      <button className="underline" onClick={() => setVersion(v => v + 1)}>Refresh</button>
      {!!page?.unread && <button className="btn-secondary" disabled={busy} onClick={() => read('all')}>Mark all as read</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {page?.items.length === 0 && <p className="card">Seat offers and booking updates will appear here.</p>}
    {page?.items.map(({ id, kind, booking, readAt, createdAt }) => {
      const offered = kind === 'SEAT_OFFER';
      const live = offered && booking.status === 'PAYMENT_PENDING' && Date.parse(booking.lockExpiresAt) > now;
      return <article key={id} className={'card space-y-2 ' + (!readAt ? 'border-l-4 border-l-accent-700' : '')}>
        <div className="flex justify-between flex-wrap gap-2">
          <h3 className="font-bold">{live ? 'Your berth is on hold' : labels[kind]}</h3>
          <time className="text-sm text-gray-600">{formatDateTime(createdAt)}</time>
        </div>
        <p>{booking.trainName} · PNR {booking.pnr}</p>
        {offered && <p className="text-sm">{live ? 'Pay before ' + formatDateTime(booking.lockExpiresAt) + ' to confirm.' : 'This offer is no longer active.'}</p>}
        <div className="flex flex-wrap gap-5">
          <Link className="font-bold underline" to={'/bookings/' + booking.id}>{live ? 'Review and pay' : 'View booking'}</Link>
          {!readAt && <button className="underline" disabled={busy} onClick={() => read(id)}>Mark as read</button>}
        </div>
      </article>;
    })}
    <div className="flex gap-3">
      {before && <button className="btn-secondary" onClick={() => setHistory(history.slice(0, -1))}>Newer</button>}
      {page?.next && <button className="btn-secondary" onClick={() => setHistory([...history, page.next])}>Older</button>}
    </div>
  </section>;
}

function Saved() {
  const [items, setItems] = useState(null);
  const [date, setDate] = useState(railwayDate(1));
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    travelApi.saves().then(data => { if (active) setItems(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);
  async function remove(id) {
    try {
      await travelApi.remove(id);
      setItems(rows => rows.filter(row => row.id !== id));
    } catch (err) { setError(err.message); }
  }
  return <section className="space-y-4">
    <label className="block max-w-xs">Travel date<input type="date" className="input-field mt-1" required
      value={date} min={railwayDate()} onChange={e => setDate(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p>Loading saved trips…</p>}
    {items?.length === 0 && <p className="card">Save a search or favourite a train from <Link className="underline" to="/search">train results</Link>.</p>}
    {items?.map(({ id, kind, details }) => <article key={id} className="card flex justify-between items-center flex-wrap gap-3">
      <div>
        <p className="eyebrow">{kind === 'TRAIN' ? 'Favourite train ' + details.trainNumber : 'Saved search'}</p>
        <h2 className="font-bold text-xl">{details.from} → {details.to}</h2>
        <p className="text-sm">{[details.berth?.replaceAll('_', ' '), details.available && 'Available only',
          details.budget && 'From fare up to ₹' + details.budget, details.party && details.party + '+ seats',
          details.period && ['00–06', '06–12', '12–18', '18–24'][details.period] + ' IST', details.sort].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex gap-4 items-center flex-wrap">
        {date >= railwayDate() && <Link className="btn-primary" to={'/search?' + new URLSearchParams({ ...details, date })}>Check trains</Link>}
        <button className="underline" onClick={() => remove(id)}>Remove</button>
      </div>
    </article>)}
  </section>;
}

export default function TravelHub({ saved = false }) {
  const tab = ({ isActive }) => isActive ? 'btn-primary' : 'btn-secondary';
  return <div className="page-container py-10 max-w-3xl">
    <h1 className="section-heading">{saved ? 'Saved trips' : 'Notifications'}</h1>
    <nav aria-label="Travel tools" className="flex flex-wrap gap-2 my-6">
      <NavLink className={tab} to="/inbox">Inbox</NavLink>
      <NavLink className={tab} to="/saved">Saved trips</NavLink>
    </nav>
    {saved ? <Saved /> : <Inbox />}
  </div>;
}
