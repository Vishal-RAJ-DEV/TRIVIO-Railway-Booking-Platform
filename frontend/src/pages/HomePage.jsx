import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../discovery.css';
import SearchForm, { railwayDate } from '../components/search/SearchForm';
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
  const [failed, setFailed] = useState(false);
  const [recentBookings, setRecentBookings] = useState([]);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setRecentBookings([]);
    if (isAuthenticated) {
      bookingApi.list(null, 1, 3).then((res) => {
        const data = res.data || res;
        if (active) setRecentBookings(data.bookings || []);
      }).catch(() => {
        if (active) setFailed(true);
      });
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
            <span className="eyebrow">Trivio &middot; Rail journeys in India</span>
            <h1>Where to <em>next?</em></h1>
            <p>Compare fares, check your stops and pick a berth.</p>
          </div>
          <svg viewBox="0 0 640 300" aria-hidden="true">
            <defs>
              <pattern id="coach" width="126" height="40" patternUnits="userSpaceOnUse">
                <rect width="123" height="40" rx="6" fill="#fffaf0" />
                <path stroke="#e8502e" strokeWidth="7" d="M0 31H123" />
                {[0,1,2,3,4].map(i => <rect key={i} x={10 + i * 19} y="7" width="14" height="13" rx="3" fill="#29485d" />)}
                <rect x="106" y="5" width="10" height="32" rx="3" fill="#9bb7bf" />
              </pattern>
            </defs>
            <circle cx="389" cy="108" r="82" fill="#ffae54" />
            <path fill="#eac2a1" d="M0 230L120 115 193 154 300 68 438 170 555 82 640 127V300H0Z" />
            <path fill="#65979b" d="M0 240L120 160 242 192 367 130 439 154 575 95 640 124V300H0Z" />
            <path fill="#234f5c" d="M0 228Q125 196 268 236T640 162V300H0Z" />
            <g transform="translate(79 160)">
              <rect width="561" height="40" fill="url(#coach)" />
              <path d="M0 0Q-25 0 -51 27Q-60 40 -35 40H4V0" fill="#ef532b" />
              <path d="M-35 19L-17 5H-5V19Z" fill="#16243a" />
            </g>
            <path stroke="#16243a" strokeWidth="11" d="M0 205H640M60 205V300M213 205V300M366 205V300M519 205V300" />
            <path stroke="#16243a" strokeWidth="5" fill="none" d="M60 283Q137 149 213 283Q290 149 366 283Q443 149 519 283Q596 149 672 283" />
          </svg>
        </div>
      </section>
      <div className="page-container relative -mt-10"><SearchForm /></div>
      <section className="page-container py-12">
        <span className="eyebrow">Demo timetable</span>
        <h2 className="section-heading mt-2 mb-6">Explore tomorrow's trains</h2>
        <div className="route-inspiration">
          {JOURNEY_IDEAS.map(([from, to, start, end]) => (
            <Link key={from} className="route-inspiration-card"
              to={'/search?' + new URLSearchParams({ from, to, date: railwayDate(1) })}>
              <div><p className="text-xs mb-2 font-bold text-gray-500">{from} &middot; {to}</p>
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
