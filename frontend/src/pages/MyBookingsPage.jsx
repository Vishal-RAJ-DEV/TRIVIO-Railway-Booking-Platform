import { useState, useEffect } from 'react';
import { bookingApi } from '../api/booking.api';
import { BookingTools } from '../components/bookings/Standby';
import BookingCard from '../components/bookings/BookingCard';
import BookingFilters from '../components/bookings/BookingFilters';
import Pagination from '../components/ui/Pagination';
import Spinner from '../components/ui/Spinner';
import EmptyState from '../components/ui/EmptyState';

export default function MyBookingsPage() {
  const [filters, setFilters] = useState({ page: 1, status: '', period: '', search: '' });
  const [result, setResult] = useState({});
  const [query, setQuery] = useState('');
  const { page, status, period, search } = filters;
  const update = fields => setFilters(current => ({ ...current, page: 1, ...fields }));

  useEffect(() => {
    let active = true;
    setResult({});
    bookingApi.list(status, page, 10, period, search)
      .then(({ data }) => { if (active) setResult(data); })
      .catch(error => { if (active) setResult({ error: error.message }); });
    return () => { active = false; };
  }, [filters]);

  return <div className="page-shell"><div className="page-container py-9 md:py-12">
    <span className="eyebrow">Your travel history</span>
    <h1 className="section-heading mt-2 mb-6">My journeys</h1>
    <BookingTools />
    <form className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]" onSubmit={event => {
      event.preventDefault();
      update({ search: query.trim() });
    }}>
      <input className="input-field min-w-0" type="search" aria-label="Search bookings" placeholder="Station, train or booking reference"
        maxLength={100} value={query} onChange={event => setQuery(event.target.value)} />
      <select aria-label="Boarding time" className="input-field" value={period} onChange={event => update({ period: event.target.value })}>
        <option value="">All dates</option><option value="upcoming">Upcoming</option><option value="past">Past</option>
      </select>
      <button className="btn-primary">Search trips</button>
    </form>
    <BookingFilters active={status} onChange={value => update({ status: value })} />
    {result.error ? <p role="alert">{result.error} <button className="underline" onClick={() => update({ page })}>Retry</button></p>
      : !result.bookings ? <Spinner size="lg" />
      : !result.bookings.length ? <EmptyState title="No matching journeys" message="Try another station, date or booking status." />
      : <>
        <div className="space-y-3">{result.bookings.map(b => <BookingCard key={b.id} booking={b} />)}</div>
        <Pagination page={page} totalPages={result.pagination.totalPages} onPageChange={value => update({ page: value })} />
      </>}
  </div></div>;
}
