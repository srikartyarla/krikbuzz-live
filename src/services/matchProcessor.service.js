const storage = require('../storage');
const aiService = require('./ai.service');
const predictionService = require('./prediction.service');
const overSummaryService = require('./overSummary.service');
const wsManager = require('../websockets/websocketManager');
const { logInfo } = require('../utils/logger');

const SUPPORTED_OUTCOMES = new Set([
  'dot',
  'single',
  'double',
  'triple',
  'four',
  'six',
  'wicket',
  'wide',
  'noball',
  'bye',
  'legbye'
]);

const EXACT_RUNS_BY_TYPE = {
  dot: 0,
  single: 1,
  double: 2,
  triple: 3,
  four: 4,
  six: 6
};

const LINEUPS = {
  India: [
    'Rohit Sharma',
    'Yashasvi Jaiswal',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Rishabh Pant',
    'Hardik Pandya',
    'Ravindra Jadeja',
    'Axar Patel',
    'Kuldeep Yadav',
    'Jasprit Bumrah',
    'Arshdeep Singh'
  ],
  Australia: [
    'Travis Head',
    'Mitchell Marsh',
    'Josh Inglis',
    'Glenn Maxwell',
    'Marcus Stoinis',
    'Tim David',
    'Matthew Wade',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood'
  ]
};

const BOWLERS = {
  Australia: ['Mitchell Starc', 'Josh Hazlewood', 'Pat Cummins', 'Adam Zampa', 'Marcus Stoinis'],
  India: ['Jasprit Bumrah', 'Arshdeep Singh', 'Hardik Pandya', 'Kuldeep Yadav', 'Axar Patel']
};

const inFlightMatches = new Set();

function validateOutcome(outcome) {
  if (!outcome || typeof outcome !== 'object') {
    throw new Error('Delivery outcome must be an object');
  }
  if (!SUPPORTED_OUTCOMES.has(outcome.type)) {
    throw new Error(`Unsupported delivery type: ${String(outcome.type)}`);
  }
  if (!Number.isInteger(outcome.runs) || outcome.runs < 0) {
    throw new Error(`Delivery runs must be a non-negative integer, got: ${outcome.runs}`);
  }
  if (Object.prototype.hasOwnProperty.call(EXACT_RUNS_BY_TYPE, outcome.type)) {
    if (outcome.runs !== EXACT_RUNS_BY_TYPE[outcome.type]) {
      throw new Error(`Delivery type '${outcome.type}' requires runs=${EXACT_RUNS_BY_TYPE[outcome.type]}, got ${outcome.runs}`);
    }
  } else if ((outcome.type === 'wide' || outcome.type === 'noball' || outcome.type === 'bye' || outcome.type === 'legbye') && outcome.runs < 1) {
    throw new Error(`Extra delivery '${outcome.type}' must score at least 1 run`);
  }
}

function processDelivery(matchId, outcome, onMatchComplete = null) {
  if (inFlightMatches.has(matchId)) return null;
  inFlightMatches.add(matchId);

  try {
    validateOutcome(outcome);

    const match = storage.getMatch(matchId);
    if (!match || match.status !== 'live') return null;

    const existingBalls = storage.getBalls(matchId);
    const nextSeq = existingBalls.length > 0 ? existingBalls[existingBalls.length - 1].seq + 1 : 1;

    const currentRound = match.matchRound || 1;
    const currentInnings = match.currentInnings || 1;
    const battingTeam = match.battingTeam || (currentInnings === 1 ? match.team1 : match.team2);
    const bowlingTeam = match.bowlingTeam || (currentInnings === 1 ? match.team2 : match.team1);
    const battingLineup = LINEUPS[battingTeam] || LINEUPS.India;
    const bowlingUnit = BOWLERS[bowlingTeam] || BOWLERS.Australia;

    let legalBalls = match.legalBalls || 0;
    let runs = match.runs || 0;
    let wickets = match.wickets || 0;
    let extras = match.extras || 0;
    let striker = match.striker || battingLineup[0];
    let nonStriker = match.nonStriker || battingLineup[1];
    let bowler = match.bowler || bowlingUnit[0];
    let nextBatsmanIndex = typeof match.nextBatsmanIndex === 'number' ? match.nextBatsmanIndex : 2;
    let bowlerIndex = typeof match.bowlerIndex === 'number' ? match.bowlerIndex : 0;

    const isWide = outcome.type === 'wide';
    const isNoBall = outcome.type === 'noball';
    const isBye = outcome.type === 'bye';
    const isLegBye = outcome.type === 'legbye';
    const isLegal = !isWide && !isNoBall;
    const isWicket = outcome.type === 'wicket' || Boolean(outcome.isWicket);
    const ballRuns = outcome.runs;

    let extraType = null;
    let ballExtras = 0;
    let batterRuns = ballRuns;

    if (isWide) {
      extraType = 'wide';
      ballExtras = ballRuns;
      batterRuns = 0;
    } else if (isNoBall) {
      extraType = 'noball';
      ballExtras = 1;
      batterRuns = Math.max(0, ballRuns - 1);
    } else if (isBye) {
      extraType = 'bye';
      ballExtras = ballRuns;
      batterRuns = 0;
    } else if (isLegBye) {
      extraType = 'legbye';
      ballExtras = ballRuns;
      batterRuns = 0;
    }

    if (isLegal) legalBalls += 1;
    runs += ballRuns;
    extras += ballExtras;
    if (isWicket) wickets += 1;

    const completedOvers = Math.floor(legalBalls / 6);
    const ballsInCurrentOver = legalBalls % 6;
    const oversStr = `${completedOvers}.${ballsInCurrentOver}`;
    const runRate = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '0.00';

    const justCompletedOver = isLegal && ballsInCurrentOver === 0 && legalBalls > 0;
    const overNumber = isLegal
      ? (ballsInCurrentOver === 0 ? completedOvers : completedOvers + 1)
      : completedOvers + 1;
    const ballNumber = isLegal
      ? (ballsInCurrentOver === 0 ? 6 : ballsInCurrentOver)
      : ballsInCurrentOver;

    const deliveryBatsman = striker;
    const deliveryBowler = bowler;

    if (isWicket) {
      if (nextBatsmanIndex < battingLineup.length) {
        striker = battingLineup[nextBatsmanIndex];
        nextBatsmanIndex += 1;
      }
    } else if ((isBye || isLegBye ? ballRuns : batterRuns) % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (justCompletedOver) {
      [striker, nonStriker] = [nonStriker, striker];
      bowlerIndex = (bowlerIndex + 1) % bowlingUnit.length;
      bowler = bowlingUnit[bowlerIndex];
    }

    const inningsEnded =
      wickets >= 10 ||
      completedOvers >= 20 ||
      (currentInnings === 2 && match.target && runs >= match.target);

    let nextMatchState = {
      runs,
      wickets,
      overs: oversStr,
      legalBalls,
      extras,
      runRate,
      striker,
      nonStriker,
      bowler,
      nextBatsmanIndex,
      bowlerIndex,
      battingTeam,
      bowlingTeam
    };

    const fallbackCommentary = aiService.generateCommentary({
      runs: ballRuns,
      type: outcome.type,
      batsman: deliveryBatsman,
      bowler: deliveryBowler,
      isWicket
    });

    const ballObj = {
      type: 'ball',
      seq: nextSeq,
      matchId,
      round: currentRound,
      innings: currentInnings,
      over: oversStr,
      overNumber,
      ballNumber,
      batsman: deliveryBatsman,
      bowler: deliveryBowler,
      runs: ballRuns,
      batterRuns,
      extras: ballExtras,
      extraType,
      deliveryType: outcome.type,
      isLegal,
      isWicket,
      isWide,
      isNoBall,
      isBye,
      isLegBye,
      description: outcome.text || fallbackCommentary,
      commentary: fallbackCommentary,
      commentarySource: 'fallback',
      scoreboard: {
        currentInnings,
        battingTeam,
        bowlingTeam,
        runs,
        wickets,
        overs: oversStr,
        legalBalls,
        extras,
        runRate,
        target: match.target || null,
        striker,
        nonStriker,
        bowler
      },
      timestamp: new Date().toISOString()
    };

    // 1. Durable persistence BEFORE broadcast
    storage.saveBall(matchId, ballObj);

    if (inningsEnded && currentInnings === 1) {
      const target = runs + 1;
      const secondBatting = match.team2;
      const secondBowling = match.team1;
      const secondLineup = LINEUPS[secondBatting] || LINEUPS.Australia;
      const secondBowlers = BOWLERS[secondBowling] || BOWLERS.India;
      const highlights = Array.isArray(match.highlights) ? match.highlights.slice(-9) : [];
      highlights.push(`Innings 1 complete: ${battingTeam} ${runs}/${wickets} (${oversStr} ov). Target: ${target}`);

      nextMatchState = {
        currentInnings: 2,
        battingTeam: secondBatting,
        bowlingTeam: secondBowling,
        runs: 0,
        wickets: 0,
        overs: '0.0',
        legalBalls: 0,
        extras: 0,
        runRate: '0.00',
        striker: secondLineup[0],
        nonStriker: secondLineup[1],
        bowler: secondBowlers[0],
        nextBatsmanIndex: 2,
        bowlerIndex: 0,
        target,
        highlights
      };
    } else if (inningsEnded && currentInnings === 2) {
      const winnerText =
        runs >= match.target
          ? `${battingTeam} won by ${10 - wickets} wicket(s)`
          : `${bowlingTeam} won by ${match.target - 1 - runs} run(s)`;
      const highlights = Array.isArray(match.highlights) ? match.highlights.slice(-9) : [];
      highlights.push(`Match Result: ${winnerText}`);

      if (matchId === 'demo') {
        const freshLineup = LINEUPS[match.team1] || LINEUPS.India;
        const freshBowlers = BOWLERS[match.team2] || BOWLERS.Australia;
        nextMatchState = {
          status: 'live',
          matchRound: currentRound + 1,
          currentInnings: 1,
          battingTeam: match.team1,
          bowlingTeam: match.team2,
          runs: 0,
          wickets: 0,
          overs: '0.0',
          legalBalls: 0,
          extras: 0,
          runRate: '0.00',
          striker: freshLineup[0],
          nonStriker: freshLineup[1],
          bowler: freshBowlers[0],
          nextBatsmanIndex: 2,
          bowlerIndex: 0,
          target: null,
          scoredOvers: [],
          highlights
        };
        storage.clearPredictions(matchId);
      } else {
        nextMatchState.status = 'completed';
        nextMatchState.highlights = highlights;
        if (onMatchComplete) onMatchComplete(matchId);
      }
    }

    // 2. Update scoreboard state
    const updatedMatch = storage.updateMatch(matchId, nextMatchState);
    logInfo('ball_persisted', { matchId, seq: ballObj.seq, over: ballObj.over, runs: ballObj.runs });

    // 3. Score predictions after the over completes (final ball already persisted)
    if (justCompletedOver) {
      const scoredCount = predictionService.scoreCompletedOver(matchId, currentInnings, overNumber);
      if (scoredCount > 0) {
        wsManager.broadcastEvent(matchId, {
          type: 'leaderboard_update',
          matchId,
          innings: currentInnings,
          over: overNumber
        });
      }
    }

    const updatedBalls = storage.getBalls(matchId);
    const nextEligibleOver = predictionService.getNextEligibleOver(updatedMatch, updatedBalls);
    const enrichedMatch = { ...updatedMatch, nextEligibleOver };
    ballObj.scoreboard.nextEligibleOver = nextEligibleOver;
    const overSummary = overSummaryService.getSingleOverSummary(
      updatedBalls,
      currentRound,
      currentInnings,
      overNumber
    );

    // 4. Broadcast persisted delivery via WebSocket (with authoritative overSummary)
    wsManager.broadcastBall(matchId, { ...ballObj, match: enrichedMatch, overSummary });

    // 5. Asynchronous AI commentary enrichment (non-blocking)
    aiService.generateCommentaryAsync(ballObj, (enhancedText, source) => {
      const updatedBall = storage.updateBallCommentary(matchId, ballObj.seq, enhancedText, source);
      if (updatedBall) {
        wsManager.broadcastEvent(matchId, {
          type: 'commentary_update',
          matchId,
          seq: ballObj.seq,
          commentary: enhancedText,
          commentarySource: source
        });
      }
    });

    return ballObj;
  } finally {
    inFlightMatches.delete(matchId);
  }
}

module.exports = {
  validateOutcome,
  processDelivery
};
