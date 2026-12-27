const express = require('express');
const authController = require('../controllers/auth.controller');
const { authenticateUser } = require('../middlewares/authenticate.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { createRateLimiter } = require('../middlewares/rateLimit.middleware');
const { validateSignup, validateLogin } = require('../validators/auth.validator');

const authRateLimiter = createRateLimiter({
  windowMs: 60000,
  maxRequests: 30,
  keyFn: (req) => `${req.ip || 'unknown'}:${req.path}`,
  message: 'Too many authentication attempts. Please try again shortly.'
});

const router = express.Router();

router.post('/signup', authRateLimiter, validate(validateSignup), authController.signup);
router.post('/login', authRateLimiter, validate(validateLogin), authController.login);
router.post('/refresh', authRateLimiter, authController.refresh);
router.post('/logout', authController.logout);
router.get('/me', authenticateUser, authController.me);

module.exports = router;
module.exports.resetAuthRateLimits = authRateLimiter.reset;
