const express = require('express');
const { getUserContext } = require('../middlewares/getUserContext.middleware');
const {
     alerts, markRead, lookupPnr, joinStandby, leaveStandby, listStandby,
     getJourney,
     createBooking,
     getBooking,
     getUserBookings,
     cancelBooking,
     cancelPassenger,
     verifyPayment,
} = require('../controllers/booking.controller');

const router = express.Router();

// All booking routes require authentication (user context from gateway)
router.get('/alerts', getUserContext, alerts);
router.put('/alerts/:id/read', getUserContext, markRead);
router.get('/pnr/:pnr', getUserContext, lookupPnr);
router.get('/standby', getUserContext, listStandby);
router.post('/standby', getUserContext, joinStandby);
router.delete('/standby/:id', getUserContext, leaveStandby);
router.get('/journeys/:scheduleId', getUserContext, getJourney);
router.post('/bookings', getUserContext, createBooking);
router.get('/bookings', getUserContext, getUserBookings);
router.get('/bookings/:bookingId', getUserContext, getBooking);
router.post('/bookings/:bookingId/verify-payment', getUserContext, verifyPayment);
router.post('/bookings/:bookingId/passengers/:passengerId/cancel', getUserContext, cancelPassenger);
router.post('/bookings/:bookingId/cancel', getUserContext, cancelBooking);

module.exports = router;
