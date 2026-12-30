import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import StationAutocomplete from './StationAutocomplete';

export const railwayDate = (days = 0) => new Date(Date.now() + (330 + days * 1440) * 60000).toISOString().slice(0, 10);

export default function SearchForm({ from = '', to = '', date = '' }) {
  const navigate = useNavigate();
  const [start, setStart] = useState({ text: from, code: from });
  const [end, setEnd] = useState({ text: to, code: to });
  const [day, setDay] = useState(date || railwayDate(1));
  const [error, setError] = useState('');

  function submit(event) {
    event.preventDefault();
    const code = station => station.code || station.text.trim().toUpperCase();
    const a = code(start);
    const b = code(end);
    if (![a, b].every(value => /^[A-Z0-9]{1,10}$/.test(value))) {
      return setError('Select a station from the list or type its code.');
    }
    if (a === b) return setError('Choose two different stations.');
    setError('');
    navigate('/search?' + new URLSearchParams({ from: a, to: b, date: day }));
  }

  return <form onSubmit={submit} className="trip-form">
    <StationAutocomplete label="From" value={start} onChange={setStart} />
    <button type="button" className="swap" aria-label="Swap stations"
      onClick={() => { setStart(end); setEnd(start); }}>⇄</button>
    <StationAutocomplete label="To" value={end} onChange={setEnd} />
    <label>Boarding date<input className="input-field" type="date" required min={railwayDate()}
      value={day} onChange={e => setDay(e.target.value)} /></label>
    <button className="btn-accent">Search trains →</button>
    {error && <p className="col-span-full text-sm text-red-700" role="alert">{error}</p>}
  </form>;
}
