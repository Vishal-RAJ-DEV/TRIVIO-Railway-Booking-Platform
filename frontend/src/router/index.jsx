import HelpPage from '../pages/HelpPage';
import TravelHub from '../pages/TravelHub';
import AccountPage from '../pages/AccountPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import TravelDocumentPage from '../pages/TravelDocumentPage';
import TrainDetailPage from '../pages/TrainDetailPage';
import { Routes, Route } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout';
import ProtectedRoute from './ProtectedRoute';
import AdminRoute from './AdminRoute';
import HomePage from '../pages/HomePage';
import LoginPage from '../pages/LoginPage';
import SearchPage from '../pages/SearchPage';
import SeatSelectionPage from '../pages/SeatSelectionPage';
import BookingPage from '../pages/BookingPage';
import BookingDetailPage from '../pages/BookingDetailPage';
import MyBookingsPage from '../pages/MyBookingsPage';
import AdminPage from '../pages/AdminPage';
import NotFoundPage from '../pages/NotFoundPage';

export default function AppRouter() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/trains/:trainId" element={<TrainDetailPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/search" element={<SearchPage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/inbox" element={<TravelHub />} />
          <Route path="/saved" element={<TravelHub saved />} />
          <Route path="/seats/:scheduleId" element={<SeatSelectionPage />} />
          <Route path="/account/:section?" element={<AccountPage />} />
          <Route path="/bookings/:bookingId/ticket" element={<TravelDocumentPage />} />
          <Route path="/bookings/:bookingId/receipt" element={<TravelDocumentPage receipt />} />
          <Route path="/booking" element={<BookingPage />} />
          <Route path="/bookings" element={<MyBookingsPage />} />
          <Route path="/bookings/:bookingId" element={<BookingDetailPage />} />
          <Route element={<AdminRoute />}>
            <Route path="/admin/:section?/:id?" element={<AdminPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
