const storage = require('../storage');
const ApiError = require('../utils/ApiError');
const { logInfo } = require('../utils/logger');

function getMatchOrThrowLocal(matchId) {
  const match = storage.getMatch(matchId);
  if (!match) throw new ApiError(404, 'Match not found');
  return match;
}

function getNextEligibleOver(match, balls) {
  if (!match || match.status !== 'live') return null;
  const completedOvers = Math.floor((match.legalBalls || 0) / 6);
  const currentRound = match.matchRound || 1;
  const currentInnings = match.currentInnings || 1;
  const nextOverCandidate = completedOvers + 1;

  // If any delivery (including wide/noball) has already occurred in nextOverCandidate, it has started
  const overInProgress = (balls || []).some(
    (b) => (b.round || 1) === currentRound && b.innings === currentInnings && b.overNumber >= nextOverCandidate
  );

  const nextEligible = overInProgress ? nextOverCandidate + 1 : nextOverCandidate;
  return nextEligible <= 20 ? nextEligible : null;
}

function getUserPredictions(matchId, userId) {
  getMatchOrThrowLocal(matchId);
  return storage.getPredictions(matchId).filter((p) => p.userId === userId);
}

function submitPrediction(matchId, user, { innings, over, bucket }) {
  const match = getMatchOrThrowLocal(matchId);
  if (match.status !== 'live') {
    throw new ApiError(400, 'Predictions are closed for completed matches');
  }

  const targetInnings = Number(innings);
  const targetOver = Number(over);
  if (targetInnings !== match.currentInnings) {
    throw new ApiError(400, `Predictions are only open for current innings (${match.currentInnings})`);
  }

  const balls = storage.getBalls(matchId);
  const nextEligibleOver = getNextEligibleOver(match, balls);
  if (!nextEligibleOver) {
    throw new ApiError(400, 'No further overs are eligible for predictions in this innings.');
  }
  if (targetOver < nextEligibleOver) {
    throw new ApiError(400, `Prediction locked: over ${targetOver} has already begun or completed.`);
  }
  if (targetOver > nextEligibleOver) {
    throw new ApiError(400, `Predictions are only open for the next eligible over (${nextEligibleOver}).`);
  }

  const prediction = {
    id: 'pred_' + Date.now() + Math.random().toString(36).slice(2, 7),
    userId: user.id,
    userName: user.name,
    matchId,
    innings: targetInnings,
    over: targetOver,
    bucket,
    scored: false,
    points: 0,
    createdAt: new Date().toISOString()
  };

  const result = storage.savePrediction(matchId, prediction);
  if (result.duplicate) {
    throw new ApiError(409, `Duplicate prediction: you already predicted over ${targetOver} in innings ${targetInnings}.`);
  }

  return prediction;
}

function getLeaderboard(matchId) {
  getMatchOrThrowLocal(matchId);
  const predictions = storage.getPredictions(matchId);
  const userPoints = {};

  for (const p of predictions) {
    if (!userPoints[p.userId]) {
      userPoints[p.userId] = {
        userId: p.userId,
        userName: p.userName,
        points: 0,
        predictionsCount: 0,
        correctPredictions: 0
      };
    }
    userPoints[p.userId].points += p.points || 0;
    userPoints[p.userId].predictionsCount += 1;
    if (p.scored && p.points === 10) {
      userPoints[p.userId].correctPredictions += 1;
    }
  }

  return Object.values(userPoints).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.correctPredictions !== a.correctPredictions) return b.correctPredictions - a.correctPredictions;
    if (a.predictionsCount !== b.predictionsCount) return a.predictionsCount - b.predictionsCount;
    return String(a.userName || '').localeCompare(String(b.userName || ''));
  });
}

function scoreCompletedOver(matchId, innings, overNum) {
  const match = storage.getMatch(matchId);
  if (!match) return 0;

  const overKey = `${innings}:${overNum}`;
  const scoredOvers = Array.isArray(match.scoredOvers) ? match.scoredOvers : [];
  if (scoredOvers.includes(overKey)) {
    return 0;
  }

  const currentRound = match.matchRound || 1;
  const balls = storage.getBalls(matchId);
  const currentOverBalls = balls.filter(
    (b) => (b.round || 1) === currentRound && b.innings === innings && b.overNumber === overNum
  );
  const runsInOver = currentOverBalls.reduce((sum, b) => sum + b.runs, 0);

  let actualBucket = '0-5';
  if (runsInOver >= 6 && runsInOver <= 10) actualBucket = '6-10';
  else if (runsInOver >= 11) actualBucket = '11+';

  const buckets = ['0-5', '6-10', '11+'];
  const actualIdx = buckets.indexOf(actualBucket);

  const predictions = storage.getPredictions(matchId);
  let scoredCount = 0;

  const updatedPredictions = predictions.map((p) => {
    if (p.innings === innings && p.over === overNum && p.scored !== true) {
      let points = 0;
      if (p.bucket === actualBucket) {
        points = 10;
      } else {
        const predIdx = buckets.indexOf(p.bucket);
        if (predIdx !== -1 && Math.abs(actualIdx - predIdx) === 1) {
          points = 3;
        }
      }
      scoredCount += 1;
      return { ...p, scored: true, actualRuns: runsInOver, actualBucket, points };
    }
    return p;
  });

  if (scoredCount > 0) {
    storage.updatePredictions(matchId, updatedPredictions);
  }
  storage.updateMatch(matchId, { scoredOvers: [...scoredOvers, overKey] });
  logInfo('predictions_scored', { matchId, innings, overNum, runsInOver, actualBucket, scoredCount });
  return scoredCount;
}

module.exports = {
  getNextEligibleOver,
  getUserPredictions,
  submitPrediction,
  getLeaderboard,
  scoreCompletedOver
};
