const WebSocket = require('ws');
const storage = require('../storage');
const overSummaryService = require('../services/overSummary.service');
const { logInfo, logWarn } = require('../utils/logger');

const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB slow-consumer guard
const MAX_REPLAY_BUFFER = 500;

// matchId -> Set<ClientState>
const matchClients = new Map();

function safeSend(clientState, payload) {
  const { ws } = clientState;
  if (ws.readyState !== WebSocket.OPEN) return false;

  if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    logWarn('ws_slow_consumer_closed', { matchId: clientState.matchId, bufferedAmount: ws.bufferedAmount });
    ws.close(1008, 'Slow consumer backpressure');
    return false;
  }

  ws.send(payload);
  return true;
}

function registerClient(ws, matchId, sinceSeq) {
  const match = storage.getMatch(matchId);
  if (!match) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'error', message: `Match not found: ${matchId}` }));
      ws.close(1008, 'Match not found');
    }
    return null;
  }

  if (!matchClients.has(matchId)) {
    matchClients.set(matchId, new Set());
  }

  const clientState = {
    ws,
    matchId,
    lastSentSeq: sinceSeq,
    replaying: true,
    liveBuffer: []
  };

  // Register BEFORE reading history so concurrent live broadcasts are buffered rather than missed
  matchClients.get(matchId).add(clientState);

  // Load match balls once per registration and derive earliestSeq, missedBalls, and overSummaries
  const allBalls = storage.getBalls(matchId);
  const earliestSeq = allBalls.length > 0 ? allBalls[0].seq : 0;
  const historyComplete = earliestSeq === 0 || sinceSeq === 0 || earliestSeq <= sinceSeq + 1;
  const missedBalls = allBalls.filter((b) => b.seq > sinceSeq);
  let replayedCount = 0;

  for (const ball of missedBalls) {
    if (ball.seq > clientState.lastSentSeq) {
      if (!safeSend(clientState, JSON.stringify(ball))) break;
      clientState.lastSentSeq = ball.seq;
      replayedCount += 1;
    }
  }

  // Drain any live deliveries that arrived while replay was running
  if (clientState.liveBuffer.length > 0) {
    clientState.liveBuffer.sort((a, b) => a.seq - b.seq);
    for (const liveBall of clientState.liveBuffer) {
      if (liveBall.seq > clientState.lastSentSeq) {
        if (!safeSend(clientState, JSON.stringify(liveBall))) break;
        clientState.lastSentSeq = liveBall.seq;
      }
    }
    clientState.liveBuffer = [];
  }

  clientState.replaying = false;

  const currentRound = match.matchRound || 1;
  const overSummaries = overSummaryService.buildOverSummaries(allBalls, currentRound);

  safeSend(
    clientState,
    JSON.stringify({
      type: 'connected',
      matchId,
      round: currentRound,
      lastSeq: clientState.lastSentSeq,
      earliestSeq,
      historyComplete,
      replayedCount,
      overSummaries,
      message: historyComplete
        ? 'Connected to live match feed'
        : 'Connected; partial replay due to retention boundary'
    })
  );

  logInfo('ws_client_connected', { matchId, sinceSeq, replayedCount, historyComplete });
  return clientState;
}

function unregisterClient(clientState) {
  if (!clientState) return;
  const clients = matchClients.get(clientState.matchId);
  if (clients) {
    clients.delete(clientState);
    if (clients.size === 0) {
      matchClients.delete(clientState.matchId);
    }
  }
  logInfo('ws_client_disconnected', { matchId: clientState.matchId });
}

function broadcastBall(matchId, ballObj) {
  const clients = matchClients.get(matchId);
  if (!clients || clients.size === 0) return;

  const payload = JSON.stringify(ballObj);
  for (const clientState of clients) {
    if (clientState.replaying) {
      if (clientState.liveBuffer.length < MAX_REPLAY_BUFFER) {
        clientState.liveBuffer.push(ballObj);
      } else {
        logWarn('ws_replay_buffer_overflow', { matchId });
        clientState.ws.close(1008, 'Replay buffer overflow');
      }
      continue;
    }
    if (ballObj.seq > clientState.lastSentSeq) {
      if (safeSend(clientState, payload)) {
        clientState.lastSentSeq = ballObj.seq;
      }
    }
  }
}

function broadcastEvent(matchId, eventObj) {
  const clients = matchClients.get(matchId);
  if (!clients || clients.size === 0) return;

  const payload = JSON.stringify(eventObj);
  for (const clientState of clients) {
    safeSend(clientState, payload);
  }
}

module.exports = {
  registerClient,
  unregisterClient,
  broadcastBall,
  broadcastEvent
};
