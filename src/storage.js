const fs = require('fs');
const path = require('path');
const { getDataDir } = require('./config/environment');

function getFilePaths() {
  const dir = getDataDir();
  return {
    DATA_DIR: dir,
    USERS_FILE: path.join(dir, 'users.json'),
    MATCHES_FILE: path.join(dir, 'matches.json'),
    BALLS_FILE: path.join(dir, 'balls.json'),
    PREDICTIONS_FILE: path.join(dir, 'predictions.json'),
    CHAT_FILE: path.join(dir, 'chat.json'),
    REFRESH_TOKENS_FILE: path.join(dir, 'refresh_tokens.json')
  };
}

const fileCache = new Map();

function getMaxRetainedBalls() {
  const configured = Number(process.env.MAX_RETAINED_BALLS);
  return Number.isInteger(configured) && configured > 0 ? configured : 2000;
}

function readJson(file, defaultVal) {
  if (!fs.existsSync(file)) {
    fileCache.delete(file);
    return defaultVal;
  }
  const stat = fs.statSync(file);
  const cached = fileCache.get(file);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.data;
  }

  const raw = fs.readFileSync(file, 'utf8');
  if (!raw.trim()) {
    return defaultVal;
  }
  try {
    const parsed = JSON.parse(raw);
    fileCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, data: parsed });
    return parsed;
  } catch (err) {
    fileCache.delete(file);
    // Surface corruption instead of silently returning empty data and overwriting runtime files
    throw new Error(`Storage read error in ${path.basename(file)}: ${err.message}`);
  }
}

function writeJson(file, data) {
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpFile = `${file}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
  const stat = fs.statSync(file);
  fileCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, data });
}

function createDefaultDemoMatch() {
  return {
    id: 'demo',
    title: 'India vs Australia, 1st T20I (Live Demo)',
    team1: 'India',
    team2: 'Australia',
    status: 'live',
    matchRound: 1,
    currentInnings: 1,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    runs: 0,
    wickets: 0,
    overs: '0.0',
    legalBalls: 0,
    extras: 0,
    runRate: '0.00',
    striker: 'Rohit Sharma',
    nonStriker: 'Virat Kohli',
    bowler: 'Mitchell Starc',
    nextBatsmanIndex: 2,
    bowlerIndex: 0,
    target: null,
    scoredOvers: [],
    highlights: []
  };
}

function initStorage() {
  const {
    DATA_DIR,
    USERS_FILE,
    MATCHES_FILE,
    BALLS_FILE,
    PREDICTIONS_FILE,
    CHAT_FILE,
    REFRESH_TOKENS_FILE
  } = getFilePaths();

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const matches = readJson(MATCHES_FILE, []);
  if (!Array.isArray(matches) || !matches.some((m) => m.id === 'demo')) {
    const updated = Array.isArray(matches) ? matches : [];
    updated.unshift(createDefaultDemoMatch());
    writeJson(MATCHES_FILE, updated);
  }

  if (!fs.existsSync(USERS_FILE)) writeJson(USERS_FILE, []);
  if (!fs.existsSync(BALLS_FILE)) writeJson(BALLS_FILE, {});
  if (!fs.existsSync(PREDICTIONS_FILE)) writeJson(PREDICTIONS_FILE, {});
  if (!fs.existsSync(CHAT_FILE)) writeJson(CHAT_FILE, {});
  if (!fs.existsSync(REFRESH_TOKENS_FILE)) writeJson(REFRESH_TOKENS_FILE, []);
}

initStorage();

module.exports = {
  initStorage,
  createDefaultDemoMatch,
  getUsers: () => readJson(getFilePaths().USERS_FILE, []),
  saveUsers: (users) => writeJson(getFilePaths().USERS_FILE, users),
  findUserById: (id) => {
    const users = readJson(getFilePaths().USERS_FILE, []);
    return users.find((u) => u.id === id) || null;
  },
  getMatches: () => readJson(getFilePaths().MATCHES_FILE, []),
  saveMatches: (matches) => writeJson(getFilePaths().MATCHES_FILE, matches),
  getMatch: (id) => {
    const matches = readJson(getFilePaths().MATCHES_FILE, []);
    return matches.find((m) => m.id === id) || null;
  },
  updateMatch: (id, updater) => {
    const { MATCHES_FILE } = getFilePaths();
    const matches = readJson(MATCHES_FILE, []);
    const idx = matches.findIndex((m) => m.id === id);
    if (idx !== -1) {
      matches[idx] = typeof updater === 'function' ? updater(matches[idx]) : { ...matches[idx], ...updater };
      writeJson(MATCHES_FILE, matches);
      return matches[idx];
    }
    return null;
  },
  getBalls: (matchId) => {
    const allBalls = readJson(getFilePaths().BALLS_FILE, {});
    const list = allBalls[matchId] || [];
    return list.slice().sort((a, b) => a.seq - b.seq);
  },
  getEarliestBallSeq: (matchId) => {
    const allBalls = readJson(getFilePaths().BALLS_FILE, {});
    const list = allBalls[matchId] || [];
    if (list.length === 0) return 0;
    return list.reduce((min, b) => (b.seq < min ? b.seq : min), list[0].seq);
  },
  getBallsSince: (matchId, since = 0, limit = null) => {
    const allBalls = readJson(getFilePaths().BALLS_FILE, {});
    const list = (allBalls[matchId] || [])
      .filter((b) => b.seq > since)
      .sort((a, b) => a.seq - b.seq);
    if (limit && limit > 0 && list.length > limit) {
      return list.slice(-limit);
    }
    return list;
  },
  saveBall: (matchId, ball) => {
    const { BALLS_FILE } = getFilePaths();
    const allBalls = readJson(BALLS_FILE, {});
    if (!allBalls[matchId]) allBalls[matchId] = [];
    const existing = allBalls[matchId];
    const lastSeq = existing.length > 0 ? existing[existing.length - 1].seq : 0;
    if (typeof ball.seq !== 'number' || !Number.isInteger(ball.seq) || ball.seq <= lastSeq) {
      throw new Error(`Invalid or duplicate sequence number ${ball.seq} (lastSeq=${lastSeq})`);
    }
    // Bounded retention: protect against unbounded JSON growth while preserving active match round history
    existing.push(ball);
    const maxRetained = getMaxRetainedBalls();
    if (existing.length > maxRetained) {
      const currentRound = ball.round || 1;
      const activeRoundBalls = existing.filter((b) => (b.round || 1) === currentRound);
      if (activeRoundBalls.length >= maxRetained) {
        allBalls[matchId] = activeRoundBalls.slice(-maxRetained);
      } else {
        allBalls[matchId] = existing.slice(-maxRetained);
      }
    }
    writeJson(BALLS_FILE, allBalls);
  },
  updateBallCommentary: (matchId, seq, commentary, commentarySource) => {
    const { BALLS_FILE } = getFilePaths();
    const allBalls = readJson(BALLS_FILE, {});
    const list = allBalls[matchId];
    if (!Array.isArray(list)) return null;
    const idx = list.findIndex((b) => b.seq === seq);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], commentary, commentarySource };
    writeJson(BALLS_FILE, allBalls);
    return list[idx];
  },
  getPredictions: (matchId) => {
    const allPreds = readJson(getFilePaths().PREDICTIONS_FILE, {});
    return allPreds[matchId] || [];
  },
  savePrediction: (matchId, pred) => {
    const { PREDICTIONS_FILE } = getFilePaths();
    const allPreds = readJson(PREDICTIONS_FILE, {});
    if (!allPreds[matchId]) allPreds[matchId] = [];
    const duplicate = allPreds[matchId].some(
      (p) => p.userId === pred.userId && p.innings === pred.innings && p.over === pred.over
    );
    if (duplicate) {
      return { created: false, duplicate: true };
    }
    allPreds[matchId].push(pred);
    writeJson(PREDICTIONS_FILE, allPreds);
    return { created: true, duplicate: false };
  },
  updatePredictions: (matchId, preds) => {
    const { PREDICTIONS_FILE } = getFilePaths();
    const allPreds = readJson(PREDICTIONS_FILE, {});
    allPreds[matchId] = preds;
    writeJson(PREDICTIONS_FILE, allPreds);
  },
  clearPredictions: (matchId) => {
    const { PREDICTIONS_FILE } = getFilePaths();
    const allPreds = readJson(PREDICTIONS_FILE, {});
    allPreds[matchId] = [];
    writeJson(PREDICTIONS_FILE, allPreds);
  },
  getChat: (matchId) => {
    const allChat = readJson(getFilePaths().CHAT_FILE, {});
    return allChat[matchId] || [];
  },
  saveChat: (matchId, msg) => {
    const { CHAT_FILE } = getFilePaths();
    const allChat = readJson(CHAT_FILE, {});
    if (!allChat[matchId]) allChat[matchId] = [];
    allChat[matchId].push(msg);
    if (allChat[matchId].length > 200) {
      allChat[matchId] = allChat[matchId].slice(-200);
    }
    writeJson(CHAT_FILE, allChat);
  },
  getRefreshTokens: () => readJson(getFilePaths().REFRESH_TOKENS_FILE, []),
  saveRefreshTokens: (tokens) => writeJson(getFilePaths().REFRESH_TOKENS_FILE, tokens)
};
