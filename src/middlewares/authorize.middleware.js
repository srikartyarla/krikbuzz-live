const ApiError = require('../utils/ApiError');
const { logWarn } = require('../utils/logger');

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Unauthorized: Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      logWarn('auth_role_forbidden', { userId: req.user.id, role: req.user.role, required: allowedRoles });
      return next(new ApiError(403, 'Forbidden: Insufficient permissions'));
    }
    return next();
  };
}

module.exports = { authorizeRoles };
