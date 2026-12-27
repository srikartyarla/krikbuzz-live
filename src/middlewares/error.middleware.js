const ApiError = require('../utils/ApiError');
const { logError } = require('../utils/logger');

function errorHandler(err, req, res, next) {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'Invalid JSON request body',
      message: 'Invalid JSON request body',
      errors: []
    });
  }

  if (err && err.message === 'CORS origin not allowed') {
    return res.status(403).json({
      success: false,
      error: 'CORS origin not allowed',
      message: 'CORS origin not allowed',
      errors: []
    });
  }

  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      error: err.message,
      message: err.message,
      errors: err.errors || []
    });
  }

  logError('unhandled_error', { path: req.originalUrl, method: req.method, message: err.message });
  return res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: 'Internal server error',
    errors: []
  });
}

module.exports = { errorHandler };
