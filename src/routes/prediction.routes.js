const express = require('express');
const predictionController = require('../controllers/prediction.controller');
const { authenticateUser } = require('../middlewares/authenticate.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { validateMatchIdParam } = require('../validators/match.validator');
const { validatePrediction } = require('../validators/prediction.validator');

const router = express.Router();

router.get('/:id/predictions', validate(validateMatchIdParam), authenticateUser, predictionController.getMyPredictions);
router.post('/:id/predictions', validate(validatePrediction), authenticateUser, predictionController.createPrediction);
router.get('/:id/leaderboard', validate(validateMatchIdParam), authenticateUser, predictionController.getLeaderboard);

module.exports = router;
