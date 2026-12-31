const asyncHandler = require('../utils/asyncHandler');
const account = require('../services/account.service');
const sessions = require('../services/session.service');
const { config } = require('../config');

const handle = fn => asyncHandler(async (req, res) => {
     const data = await fn(req, res);
     res.json({ success: true, data });
});

const help = require('../services/help.service');
exports.requests = handle(req => help.list(req.user.id, req.query));
exports.ask = handle(req => help.ask(req.user.id, req.body || {}));

const travel = require('../services/travel.service');
exports.travelSaves = handle(req => travel.list(req.user.id));
exports.saveTravel = handle(req => travel.save(req.user.id, req.body || {}));
exports.removeTravel = handle(req => travel.remove(req.user.id, req.params.id));

exports.passengers = handle(req => account.passengers(req.user.id));
exports.savePassenger = handle(req => account.savePassenger(req.user.id, req.params.id, req.body || {}));
exports.removePassenger = handle(req => account.removePassenger(req.user.id, req.params.id));
exports.security = handle(req => account.security(req.user.id, req.user.sid));
exports.revoke = handle(req => sessions.revoke(req.user.id, req.params.id));

const cookie = { httpOnly: true, sameSite: 'strict', secure: config.NODE_ENV === 'production', path: '/' };

exports.changePassword = handle(async (req, res) => {
     await account.changePassword(req.user.id, req.body?.currentPassword, req.body?.password);
     res.clearCookie('accessToken').clearCookie('refreshToken');
});

exports.requestReset = handle(async (req, res) => {
     const session = await account.requestReset(req.body?.email);
     res.cookie('reset_session', session, { ...cookie, maxAge: config.OTP_TTL * 1000 });
});

exports.resetPassword = handle(async (req, res) => {
     await account.resetPassword(req.cookies.reset_session, req.body?.otp, req.body?.password);
     res.clearCookie('reset_session', cookie);
});
