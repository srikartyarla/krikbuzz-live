const matchProcessor = require('./matchProcessor.service');
const { logInfo, logError } = require('../utils/logger');

const matchSimulators = {};

function pickRandomOutcome() {
  const outcomes = [
    { runs: 0, type: 'dot', text: 'Defended solidly back to the bowler.' },
    { runs: 1, type: 'single', text: 'Pushed into the gap for a quick single.' },
    { runs: 2, type: 'double', text: 'Good running between the wickets, couple taken.' },
    { runs: 4, type: 'four', text: 'CRACKED! Beautiful shot through cover for FOUR!' },
    { runs: 6, type: 'six', text: 'MASSIVE! That has sailed way over deep mid-wicket for a huge SIX!' },
    { runs: 0, type: 'wicket', text: 'OUT! Clean bowled! The bails are sent flying!' },
    { runs: 1, type: 'wide', text: 'Wide ball down the leg side, extra run added.' },
    { runs: 1, type: 'noball', text: 'Overstepped! No-ball called by the umpire, extra run added.' },
    { runs: 1, type: 'bye', text: 'Beaten past the bat and keeper, quick bye taken.' },
    { runs: 1, type: 'legbye', text: 'Deflected off the pad into the gap for a leg-bye.' }
  ];

  const rand = Math.random();
  if (rand < 0.32) return outcomes[0];
  if (rand < 0.60) return outcomes[1];
  if (rand < 0.71) return outcomes[2];
  if (rand < 0.81) return outcomes[3];
  if (rand < 0.88) return outcomes[4];
  if (rand < 0.92) return outcomes[5];
  if (rand < 0.95) return outcomes[6];
  if (rand < 0.97) return outcomes[7];
  if (rand < 0.985) return outcomes[8];
  return outcomes[9];
}

function generateNextBall(matchId, forcedOutcome = null) {
  try {
    const outcome = forcedOutcome || pickRandomOutcome();
    return matchProcessor.processDelivery(matchId, outcome, stopSimulation);
  } catch (err) {
    logError('simulator_tick_error', { matchId, message: err.message });
    if (forcedOutcome) throw err;
    return null;
  }
}

function startSimulation(matchId, intervalMs = 3000) {
  if (matchSimulators[matchId]) return false;

  logInfo('simulator_started', { matchId, intervalMs });
  matchSimulators[matchId] = setInterval(() => {
    generateNextBall(matchId);
  }, intervalMs);
  return true;
}

function stopSimulation(matchId) {
  if (matchSimulators[matchId]) {
    clearInterval(matchSimulators[matchId]);
    delete matchSimulators[matchId];
    logInfo('simulator_stopped', { matchId });
    return true;
  }
  return false;
}

function stopAllSimulations() {
  for (const matchId of Object.keys(matchSimulators)) {
    stopSimulation(matchId);
  }
}

function isSimulationRunning(matchId) {
  return Boolean(matchSimulators[matchId]);
}

module.exports = {
  startSimulation,
  stopSimulation,
  stopAllSimulations,
  isSimulationRunning,
  generateNextBall
};
