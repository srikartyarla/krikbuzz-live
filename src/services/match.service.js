const storage = require('../storage');
const ApiError = require('../utils/ApiError');
const { getNextEligibleOver } = require('./prediction.service');
const { buildOverSummaries } = require('./overSummary.service');

function getMatches() {
  return storage.getMatches().map((m) => ({
    ...m,
    nextEligibleOver: getNextEligibleOver(m, storage.getBalls(m.id))
  }));
}

function getMatchOrThrow(matchId) {
  const match = storage.getMatch(matchId);
  if (!match) {
    throw new ApiError(404, 'Match not found');
  }
  return match;
}

function getBallsSince(matchId, since = 0) {
  const match = getMatchOrThrow(matchId);
  const allBalls = storage.getBalls(matchId);
  const balls = allBalls.filter((b) => b.seq > since);
  const earliestSeq = storage.getEarliestBallSeq(matchId);
  const currentRound = match.matchRound || 1;
  const overSummaries = buildOverSummaries(allBalls, currentRound);
  return {
    balls,
    match: {
      ...match,
      nextEligibleOver: getNextEligibleOver(match, allBalls)
    },
    overSummaries,
    earliestSeq
  };
}

module.exports = {
  getMatches,
  getMatchOrThrow,
  getBallsSince
};
