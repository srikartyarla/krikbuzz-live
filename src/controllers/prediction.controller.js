const asyncHandler = require('../utils/asyncHandler');
const predictionService = require('../services/prediction.service');

const getMyPredictions = asyncHandler(async (req, res) => {
  const predictions = predictionService.getUserPredictions(req.params.id, req.user.id);
  res.json({ predictions });
});

const createPrediction = asyncHandler(async (req, res) => {
  const prediction = predictionService.submitPrediction(req.params.id, req.user, req.body);
  res.status(201).json({ message: 'Prediction saved', prediction });
});

const getLeaderboard = asyncHandler(async (req, res) => {
  const leaderboard = predictionService.getLeaderboard(req.params.id);
  res.json({ leaderboard });
});

module.exports = {
  getMyPredictions,
  createPrediction,
  getLeaderboard
};
