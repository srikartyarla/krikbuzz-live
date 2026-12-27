const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../config/environment');
const ApiError = require('../utils/ApiError');
const { logWarn } = require('../utils/logger');

function authenticateUser(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new ApiError(401, 'Unauthorized: Missing or invalid token'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new ApiError(401, 'Unauthorized: Missing token'));
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (!decoded || !decoded.id || !decoded.role) {
      return next(new ApiError(401, 'Unauthorized: Invalid token claims'));
    }
    req.user = decoded;
    return next();
  } catch (err) {
    logWarn('auth_token_rejected', { reason: err.message });
    return next(new ApiError(401, 'Unauthorized: Invalid or expired token'));
  }
}

module.exports = { authenticateUser };
