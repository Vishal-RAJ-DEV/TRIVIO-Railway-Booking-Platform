const express = require('express');
const router = express.Router();
const { sendOTP, verifyOTP, login, rotateRefreshToken, verifyGoogleIdToken, logout } = require('../controllers/auth.controller');

router.post('/send-otp', sendOTP);
router.post('/verify-otp', verifyOTP);
router.post('/login', login);
router.post('/refresh', rotateRefreshToken);
router.post('/google-auth', verifyGoogleIdToken);
router.post('/logout', logout);

const account = require('../controllers/account.controller');
router.post('/forgot-password', account.requestReset);
router.post('/reset-password', account.resetPassword);

module.exports = router;
