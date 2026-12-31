const express = require('express');
const { requireAuth } = require('../middlewares/auth.middleware');
const { callService } = require('../services/staff.service');
const { staffEndpoint } = require('../middlewares/admin.middleware');
const staffRoutes = require('./staff.route');
const { createProxy, getCircuitBreakerStatus } = require('../services/proxy');
const { ipRateLimit, endpointRateLimit, combinedRateLimit } = require('../middlewares/rateLimiting.middleware')
const { config } = require('../config');

const router = express.Router();

// ===========================
// Service Proxy Routes
// ===========================

/**
 * USER SERVICE ROUTES
 * Gateway Path: /api/users/auth/login
 * Service Path: /auth/login
**/

const userServiceProxy = createProxy('userService', config.SERVICES.USER_SERVICE_URL);

// public routes
router.post(
     '/users/auth/send-otp',
     endpointRateLimit(5, 3600000), // 5 requests per hour
     userServiceProxy
);

router.post(
     '/users/auth/verify-otp',
     endpointRateLimit(10, 3600000), // 10 requests per hour
     userServiceProxy
);

router.post(
     '/users/auth/login',
     endpointRateLimit(100, 900000),// 100 requests per 15 minutes
     userServiceProxy
);

router.post(
     '/users/auth/google-auth',
     endpointRateLimit(10, 900000), // 10 requests per 15 minutes
     userServiceProxy
);

router.post(
     '/users/auth/refresh',
     endpointRateLimit(20, 900000), // 20 requests per 15 minutes
     userServiceProxy
);

router.post(
     '/users/auth/logout',
     endpointRateLimit(30, 900000),
     userServiceProxy
);

router.post('/users/auth/forgot-password', endpointRateLimit(5, 3600000), userServiceProxy);
router.post('/users/auth/reset-password', endpointRateLimit(10, 3600000), userServiceProxy);

// private routes
router.get('/users/user/help', requireAuth, combinedRateLimit(), userServiceProxy);
router.post('/users/user/help', requireAuth, endpointRateLimit(5, 60000), userServiceProxy);
router.get('/users/user/travel-saves', requireAuth, combinedRateLimit(), userServiceProxy);
router.post('/users/user/travel-saves', requireAuth, combinedRateLimit(), userServiceProxy);
router.delete('/users/user/travel-saves/:id', requireAuth, combinedRateLimit(), userServiceProxy);
router.get('/users/user/passengers', requireAuth, combinedRateLimit(), userServiceProxy);
router.post('/users/user/passengers', requireAuth, combinedRateLimit(), userServiceProxy);
router.put('/users/user/passengers/:id', requireAuth, combinedRateLimit(), userServiceProxy);
router.delete('/users/user/passengers/:id', requireAuth, combinedRateLimit(), userServiceProxy);
router.get('/users/user/security', requireAuth, combinedRateLimit(), userServiceProxy);
router.delete('/users/user/sessions/:id', requireAuth, combinedRateLimit(), userServiceProxy);
router.put('/users/user/password', requireAuth, endpointRateLimit(5, 900000), userServiceProxy);

router.get(
     '/users/user/profile',
     requireAuth,
     combinedRateLimit(),
     userServiceProxy
)

router.put(
     '/users/user/profile',
     requireAuth,
     combinedRateLimit(),
     userServiceProxy
)

router.delete(
     '/users/user/profile',
     requireAuth,
     combinedRateLimit(),
     userServiceProxy
)

router.use('/admins', requireAuth, combinedRateLimit(), staffRoutes);

// ===========================
// SEARCH SERVICE ROUTES (public - no auth required)
// ===========================
const searchServiceProxy = createProxy('searchService', config.SERVICES.SEARCH_SERVICE_URL);

router.get('/search/running/:id', endpointRateLimit(60, 60000), async (req, res) => {
     if (!/^[a-zA-Z0-9_-]{1,100}$/.test(req.params.id)) return res.sendStatus(400);
     try {
          const result = await callService('public', 'ADMIN', '/staff/running/' + req.params.id);
          res.set('Cache-Control', 'no-store').json(result);
     } catch (error) {
          res.sendStatus(error.response?.status === 404 ? 404 : 503);
     }
});

router.get('/search/departures', endpointRateLimit(60, 60000), searchServiceProxy);

router.get(
     '/search/trains',
     endpointRateLimit(60, 60000), // 60 requests per minute
     searchServiceProxy
);

router.get(
     '/search/autocomplete',
     endpointRateLimit(120, 60000), // 120 requests per minute
     searchServiceProxy
);

// ===========================
// INVENTORY SERVICE ROUTES (public read-only)
// ===========================
const inventoryServiceProxy = createProxy('inventoryService', config.SERVICES.INVENTORY_SERVICE_URL);

// Public: aggregate availability (used by search results)
router.get(
     '/inventory/schedules/:scheduleId/availability',
     endpointRateLimit(120, 60000), // 120 requests per minute
     inventoryServiceProxy
);

// Authenticated: individual seat statuses
router.get(
     '/inventory/schedules/:scheduleId/seats',
     requireAuth,
     combinedRateLimit(),
     inventoryServiceProxy
);

// Note: lock/unlock/confirm/cancel-booking are now internal-only
// (called by booking-service directly, not through the gateway)

// ===========================
// BOOKING SERVICE ROUTES
// ===========================
const bookingServiceProxy = createProxy('bookingService', config.SERVICES.BOOKING_SERVICE_URL);

router.get('/bookings/alerts', requireAuth, combinedRateLimit(), bookingServiceProxy);
router.put('/bookings/alerts/:id/read', requireAuth, combinedRateLimit(), bookingServiceProxy);
router.get('/bookings/pnr/:pnr', requireAuth, combinedRateLimit(), bookingServiceProxy);
router.get('/bookings/standby', requireAuth, combinedRateLimit(), bookingServiceProxy);
router.post('/bookings/standby', requireAuth, endpointRateLimit(5, 60000), bookingServiceProxy);
router.delete('/bookings/standby/:id', requireAuth, combinedRateLimit(), bookingServiceProxy);

router.get('/bookings/journeys/:scheduleId', requireAuth, combinedRateLimit(), bookingServiceProxy);

router.post(
     '/bookings/bookings',
     requireAuth,
     endpointRateLimit(5, 60000), // 5 booking attempts per minute
     bookingServiceProxy
);

router.get(
     '/bookings/bookings',
     requireAuth,
     combinedRateLimit(),
     bookingServiceProxy
);

router.get(
     '/bookings/bookings/:bookingId',
     requireAuth,
     combinedRateLimit(),
     bookingServiceProxy
);

router.post(
     '/bookings/bookings/:bookingId/verify-payment',
     requireAuth,
     combinedRateLimit(),
     bookingServiceProxy
);

router.post(
     '/bookings/bookings/:bookingId/passengers/:passengerId/cancel',
     requireAuth,
     combinedRateLimit(),
     bookingServiceProxy
);

router.post(
     '/bookings/bookings/:bookingId/cancel',
     requireAuth,
     combinedRateLimit(),
     bookingServiceProxy
);

// ===========================
// PAYMENT SERVICE ROUTES (webhook only - public)
// ===========================
const paymentServiceProxy = createProxy('paymentService', config.SERVICES.PAYMENT_SERVICE_URL);

// Razorpay webhook (public — no auth, signature-verified by payment-service)
router.post(
     '/payments/webhooks/razorpay',
     paymentServiceProxy
);

// Gateway Health Status

router.get('/gateway/health', (req, res) => {
     res.status(200).json({
          success: true,
          message: "API Gateway is healthy",
          timestamp: new Date().toISOString()
     });
});

router.get('/gateway/circuit-breakers', requireAuth, combinedRateLimit(), staffEndpoint('audit.read', () => ({
     success: true, circuitBreakers: getCircuitBreakerStatus(),
})));

module.exports = router;