const express = require('express');
const aiController = require('../controllers/ai.controller');
const { authenticateUser } = require('../middlewares/authenticate.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { validateAsk } = require('../validators/ai.validator');

const router = express.Router();

router.post('/:id/ask', validate(validateAsk), authenticateUser, aiController.askMatch);

module.exports = router;
