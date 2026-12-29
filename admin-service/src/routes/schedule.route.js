const express = require('express');
const { getTimetable, createSchedule, cancelSchedule, getAllSchedules } = require('../controllers/schedule.controller');
const { getUserContext } = require('../middlewares/getUserContext.middleware');

const { internalAuth } = require('../middlewares/internalAuth.middleware');
const router = express.Router();

router.get('/internal/:scheduleId', internalAuth, getTimetable);
router.post("/schedule", getUserContext, createSchedule);
router.put('/schedule/:scheduleId', getUserContext, cancelSchedule);
router.get('/schedule', getUserContext, getAllSchedules);
module.exports = router;