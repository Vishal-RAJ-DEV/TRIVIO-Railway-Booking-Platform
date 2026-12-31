CREATE INDEX "booking_history_order" ON bookings ("userId", "createdAt" DESC, id);
CREATE INDEX "passengers_bookingId_idx" ON passengers ("bookingId");
