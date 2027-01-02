import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import '../../platform.css';
import Navbar from './Navbar';
import Footer from './Footer';
import { ToastProvider } from '../ui/Toast';

export default function AppLayout() {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  const main = useRef(null);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    main.current.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);

  return (
    <ToastProvider>
      <div className="flex flex-col min-h-screen">
        <a href="#main" className="skip-link">Skip to main content</a>
        <Navbar />
        <main id="main" ref={main} tabIndex={-1} className="flex-1 min-w-0">
          <Outlet />
        </main>
        <Footer />
      </div>
    </ToastProvider>
  );
}
