const { config } = require('../config');
const { roles } = require('../../../shared/utils/staff');
const { callService, protectedId } = require('../services/staff.service');
const { ForbiddenError, BadRequestError, ServiceUnavailableError } = require('../utils/error');

function authorize(role, permission) {
     return Object.hasOwn(roles, role) && roles[role].length > 0 &&
          (!permission || roles[role].includes(permission));
}

// Record intent first. A downstream timeout leaves a reviewable action and never retries a write.
function staffEndpoint(permission, handler, action) {
     return async (req, res, next) => {
          const actorId = req.user.id;
          const call = (service, path, options) => callService(actorId, service, path, options);
          const target = req.params.id || 'new';
          const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
          const finish = (id, statusCode, created) => call('ADMIN', '/staff/actions/' + id, {
               method: 'PUT', data: { statusCode, target: created },
          });
          let logId;
          try {
               const identity = (await call('USER', '/staff/identity/' + actorId)).data;
               const role = protectedId(actorId) ? 'ADMINISTRATOR' : identity.role;
               if (action) {
                    const result = await call('ADMIN', '/staff/actions', {
                         method: 'POST', data: {
                              actorId, role, target, reason: reason.slice(0, 500),
                              action: action === 'USER_ROLE' && Object.hasOwn(roles, req.body?.role)
                                   ? 'USER_ROLE_' + req.body.role : action,
                         },
                    });
                    logId = result.data.id;
               }
               if (identity.suspended || !authorize(role, permission)) {
                    throw new ForbiddenError('Staff permission required', 'ADMIN_FORBIDDEN');
               }
               if (req.params.id && !/^[a-zA-Z0-9_-]{1,100}$/.test(req.params.id)) throw new BadRequestError('Invalid reference');
               if (action && (reason.length < 3 || reason.length > 500)) {
                    throw new BadRequestError('A reason of 3 to 500 characters is required');
               }
               const result = await handler({ req, call, actorId, role, permissions: roles[role], target });
               const status = action?.startsWith('CREATE_') ? 201 : 200;
               if (logId) {
                    const id = logId;
                    logId = null;
                    await finish(id, status, target === 'new' ? result.data?.id : undefined);
               }
               res.set('Cache-Control', 'no-store').status(status).json(result);
          } catch (error) {
               const status = error.response?.status || error.statusCode || 503;
               if (logId) {
                    try { await finish(logId, status); }
                    catch { return next(new ServiceUnavailableError('Audit completion pending. Review before retrying.')); }
               }
               if (error.response && status < 500) return res.status(status).json(error.response.data);
               if (error.statusCode) return next(error);
               next(new ServiceUnavailableError('Staff service unavailable. Check the record before retrying.'));
          }
     };
}

module.exports = { staffEndpoint, authorize };
