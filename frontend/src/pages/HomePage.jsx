import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import SearchForm from '../components/search/SearchForm';
import BookingCard from '../components/bookings/BookingCard';
import { useAuthStore } from '../store/auth.store';
import { bookingApi } from '../api/booking.api';

const FEATURES = [
  { mark: '⌕', title: 'Search & compare', description: 'Find routes and compare available trains in one place.' },
  { mark: '▦', title: 'Choose your seat', description: 'Explore seat availability before you continue.' },
  { mark: '✓', title: 'Secure checkout', description: 'Complete your reservation with a verified payment flow.' },
  { mark: '↗', title: 'Stay in control', description: 'Follow your booking status from your account.' },
];

const JOURNEY_IDEAS = [
  { from: 'Delhi', to: 'Mumbai', note: 'North to the western coast' },
  { from: 'Jaipur', to: 'Agra', note: 'A heritage-filled getaway' },
  { from: 'Chennai', to: 'Bengaluru', note: 'A quick southern connection' },
];

export default function HomePage() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [recentBookings, setRecentBookings] = useState([]);

  useEffect(() => {
    let active = true;
    if (isAuthenticated) {
      bookingApi.list(null, 1, 3).then((res) => {
        const data = res.data || res;
        if (active) setRecentBookings(data.bookings || []);
      }).catch(() => {
        if (active) setRecentBookings([]);
      });
    } else {
      setRecentBookings([]);
    }
    return () => { active = false; };
  }, [isAuthenticated]);

  return (
    <div className="page-shell">
      <section className="home-hero">
        <div className="page-container">
          <div className="hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">Travel · Explore · Belong</span>
              <h1>Same tracks,<span>new stories.</span></h1>
              <p>Find your next train journey across India. Compare available services, choose your seats and book with confidence.</p>
              <div className="hero-pills">
                <span className="hero-pill">Easy train discovery</span>
                <span className="hero-pill">Live seat availability</span>
                <span className="hero-pill">Secure payments</span>
              </div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <span className="hero-sun" />
              <span className="hero-cloud hero-cloud-one" />
              <span className="hero-cloud hero-cloud-two" />
              <span className="hero-mountain hero-mountain-back" />
              <span className="hero-mountain hero-mountain-front" />
              <span className="hero-rail" />
              <div className="hero-train">
                <span className="hero-train-nose" />
                <span className="hero-train-window" />
                <span className="hero-train-window" />
                <span className="hero-train-window" />
              </div>
            </div>
          </div>

          <div className="hero-search-panel">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="eyebrow">Where will the tracks take you?</span>
                <h2 className="mt-1 text-lg font-extrabold text-primary-900">Plan your journey</h2>
              </div>
              <span className="text-xs font-semibold text-gray-400">Search available trains</span>
            </div>
            <SearchForm />
          </div>
        </div>
      </section>

      <section className="page-container py-12 md:py-16">
        <div className="mb-6">
          <span className="eyebrow">The TRIVIO experience</span>
          <h2 className="section-heading mt-2">A smoother way to travel by rail.</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">Everything you need to go from finding a train to keeping track of your booking.</p>
        </div>
        <div className="feature-grid">
          {FEATURES.map((feature) => (
            <article className="feature-card" key={feature.title}>
              <div className="feature-icon" aria-hidden="true">{feature.mark}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="page-container pb-12 md:pb-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div><span className="eyebrow">A little inspiration</span><h2 className="section-heading mt-2">Where to next?</h2></div>
          <Link to="/search" className="text-sm font-extrabold text-accent-600 hover:text-accent-700">Explore trains →</Link>
        </div>
        <div className="route-inspiration">
          {JOURNEY_IDEAS.map((journey) => (
            <Link to="/search" className="route-inspiration-card" key={journey.from + journey.to}>
              <div><strong>{journey.from} <span className="px-1 text-accent-500">→</span> {journey.to}</strong><p className="mt-1 text-xs text-gray-500">{journey.note}</p></div>
              <span className="route-arrow" aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      </section>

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
