const express = require('express');
const matchController = require('../controllers/match.controller');
const { authenticateUser } = require('../middlewares/authenticate.middleware');
const { authorizeRoles } = require('../middlewares/authorize.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { validateBallsQuery, validateSimulate } = require('../validators/match.validator');

const router = express.Router();

router.get('/', authenticateUser, matchController.listMatches);
router.get('/:id/balls', validate(validateBallsQuery), authenticateUser, matchController.getBalls);
router.post(
  '/:id/simulate',
  validate(validateSimulate),
  authenticateUser,
  authorizeRoles('admin'),
  matchController.simulate
);

module.exports = router;
