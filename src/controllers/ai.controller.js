const asyncHandler = require('../utils/asyncHandler');
const aiService = require('../services/ai.service');
const ApiError = require('../utils/ApiError');

const askMatch = asyncHandler(async (req, res) => {
  const result = await aiService.askMatchQuestion(req.params.id, req.body.question.trim());
  if (!result) {
    throw new ApiError(404, 'Match not found');
  }
  res.json(result);
});

module.exports = { askMatch };
