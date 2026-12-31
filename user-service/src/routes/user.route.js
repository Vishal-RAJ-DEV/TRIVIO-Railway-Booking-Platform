const express = require('express');
const {getUserContext} = require('../middlewares/getUserContext.middleware');
const { internalAuth } = require('../middlewares/internalAuth.middleware');
const { getProfile, updateProfile, deleteProfile, getUserInternal } = require('../controllers/user.controller');

const router = express.Router();

router.get("/profile", getUserContext, getProfile);
router.put("/profile", getUserContext, updateProfile);
router.delete("/profile", getUserContext, deleteProfile);

router.get("/internal/:userId", internalAuth, getUserInternal);

const account = require('../controllers/account.controller');
router.use(getUserContext);
router.get('/help', account.requests);
router.post('/help', account.ask);
router.get('/travel-saves', account.travelSaves);
router.post('/travel-saves', account.saveTravel);
router.delete('/travel-saves/:id', account.removeTravel);
router.get('/passengers', account.passengers);
router.post('/passengers', account.savePassenger);
router.put('/passengers/:id', account.savePassenger);
router.delete('/passengers/:id', account.removePassenger);
router.get('/security', account.security);
router.delete('/sessions/:id', account.revoke);
router.put('/password', account.changePassword);

module.exports = router;