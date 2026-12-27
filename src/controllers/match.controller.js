const asyncHandler = require('../utils/asyncHandler');
const matchService = require('../services/match.service');
const simulatorService = require('../services/simulator.service');

const listMatches = asyncHandler(async (req, res) => {
  const matches = matchService.getMatches();
  res.json({ matches });
});

const getBalls = asyncHandler(async (req, res) => {
  const since = req.query.since === undefined ? 0 : Number(req.query.since);
  const result = matchService.getBallsSince(req.params.id, since);
  res.json(result);
});

const simulate = asyncHandler(async (req, res) => {
  const matchId = req.params.id;
  matchService.getMatchOrThrow(matchId);

  const { action } = req.body || {};
  if (action === 'start') {
    simulatorService.startSimulation(matchId);
    return res.json({ message: 'Simulation started' });
  }
  if (action === 'stop') {
    simulatorService.stopSimulation(matchId);
    return res.json({ message: 'Simulation stopped' });
  }
  const ball = simulatorService.generateNextBall(matchId);
  return res.json({ message: 'Simulated single ball', ball });
});

module.exports = {
  listMatches,
  getBalls,
  simulate
};
