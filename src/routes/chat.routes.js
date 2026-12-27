const express = require('express');
const chatController = require('../controllers/chat.controller');
const { authenticateUser } = require('../middlewares/authenticate.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { createRateLimiter } = require('../middlewares/rateLimit.middleware');
const { validateMatchIdParam } = require('../validators/match.validator');
const { validateChat } = require('../validators/chat.validator');

const chatRateLimiter = createRateLimiter({
  windowMs: 10000,
  maxRequests: 5,
  keyFn: (req) => req.user.id,
  message: 'Rate limit exceeded: max 5 messages per 10 seconds'
});

const router = express.Router();

router.get('/:id/chat', validate(validateMatchIdParam), authenticateUser, chatController.getMessages);
router.post(
  '/:id/chat',
  validate(validateChat),
  authenticateUser,
  chatRateLimiter,
  chatController.postMessage
);

module.exports = {
  router,
  resetChatRateLimits: chatRateLimiter.reset
};
