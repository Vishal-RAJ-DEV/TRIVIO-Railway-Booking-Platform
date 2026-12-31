import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../discovery.css';
import SearchForm, { railwayDate } from '../components/search/SearchForm';
import RailLandscape from '../components/search/RailLandscape';
import BookingCard from '../components/bookings/BookingCard';
import { useAuthStore } from '../store/auth.store';
import { bookingApi } from '../api/booking.api';

const JOURNEY_IDEAS = [
  ['NDLS', 'MMCT', 'New Delhi', 'Mumbai Central'],
  ['JP', 'AF', 'Jaipur', 'Agra Fort'],
  ['MAS', 'SBC', 'Chennai', 'Bengaluru'],
];

export default function HomePage() {
  const userId = useAuthStore((s) => s.user?.id);
  const isAuthenticated = !!userId;
  const [pending, setPending] = useState(isAuthenticated);
  const [failed, setFailed] = useState(false);
  const [recentBookings, setRecentBookings] = useState([]);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setRecentBookings([]);
    if (isAuthenticated) {
      setPending(true);
      bookingApi.list(null, 1, 3).then((res) => {
        const data = res.data || res;
        if (active) setRecentBookings(data.bookings || []);
      }).catch(() => {
        if (active) setFailed(true);
      }).finally(() => { if (active) setPending(false); });
    } else {
      setRecentBookings([]);
    }
    return () => { active = false; };
  }, [isAuthenticated, userId]);

  return (
    <div className="page-shell">
      <section className="rail-banner">
        <div className="page-container">
          <div className="rail-copy">
            <span className="eyebrow">Rail journeys across India</span>
            <h1>Where to <em>next?</em></h1>
            <p>Find a train, compare fares and choose your berth.</p>
          </div>
          <RailLandscape />
        </div>
      </section>
      <div className="page-container relative -mt-10"><SearchForm /></div>
      <nav className="page-container shortcuts" aria-label="Travel shortcuts">
        {[
          ['/bookings', 'My trips', 'Tickets & PNR', 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4ZM15 5v3m0 3v2m0 3v3'],
          ['/saved', 'Saved trips', 'Routes & trains', 'M6 3h12v18l-6-4-6 4Z'],
          ['/inbox', 'Inbox', 'Seat offers', 'M5 16V10a7 7 0 0 1 14 0v6l2 2H3ZM10 21h4'],
          ['/help', 'Help centre', 'FAQs & support', 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 10a3 3 0 1 1 5 2l-2 2m0 3h.01'],
        ].map(([path, label, hint, d]) => <Link key={path}
          to={isAuthenticated || path === '/help' ? path : '/login?redirect=' + encodeURIComponent(path)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>
          <span><strong>{label}</strong><small>{hint}</small></span>
        </Link>)}
      </nav>
      {isAuthenticated && pending && <div className="page-container placeholder-row" role="status">Loading recent bookings…</div>}
      <section className="page-container py-10">
        <span className="eyebrow">Demo timetable</span>
        <h2 className="section-heading mt-2 mb-6">Explore tomorrow's trains</h2>
        <div className="route-inspiration">
          {JOURNEY_IDEAS.map(([from, to, start, end]) => (
            <Link key={from} className="route-inspiration-card route-poster"
              to={'/search?' + new URLSearchParams({ from, to, date: railwayDate(1) })}>
              <div><p className="text-xs mb-2 font-bold tracking-widest">{from} &nbsp; → &nbsp; {to}</p>
                <strong>{start} &rarr; {end}</strong></div>
              <span className="route-arrow" aria-hidden="true">&#8599;</span>
            </Link>
          ))}
        </div>
      </section>
      {failed && <p role="alert" className="page-container pb-8">Recent bookings unavailable. <Link className="underline" to="/bookings">Open My Bookings</Link></p>}
      {isAuthenticated && recentBookings.length > 0 && (
        <section className="page-container pb-16">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div><span className="eyebrow">Your journeys</span><h2 className="section-heading mt-2">Recent bookings</h2></div>
            <Link to="/bookings" className="text-sm font-extrabold text-accent-600 hover:text-accent-700">View all →</Link>
          </div>
          <div className="space-y-3">{recentBookings.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div>
        </section>
      )}
    </div>
  );
}
