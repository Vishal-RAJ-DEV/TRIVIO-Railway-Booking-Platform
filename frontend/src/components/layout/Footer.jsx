import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="trivio-footer">
      <div className="page-container footer-inner">
        <div>
          <Link to="/" className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path d="M5 25L15 8M12 27L20 10M19 27L25 17" stroke="#FF8A54" strokeWidth="3" strokeLinecap="round" />
                <path d="M7 25H25M10 20H22M13 15H19" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </span>
            <span><span className="brand-name">TRIVIO</span><span className="brand-tagline">JOURNEYS ACROSS INDIA</span></span>
          </Link>
          <p className="footer-note">Demo railway timetable · Tickets are for development only.</p>
        </div>
        <nav aria-label="Passenger resources" className="flex flex-wrap gap-5 text-sm font-bold">
          <Link to="/search">Find trains</Link><Link to="/help">Help centre</Link>
          <Link to="/help?tab=support">Contact support</Link>
        </nav>
      </div>
      <div className="border-t border-cream-200 py-3 text-center text-xs text-gray-500">
        © {new Date().getFullYear()} TRIVIO. Built for journeys across India.
      </div>
    </footer>
  );
}
