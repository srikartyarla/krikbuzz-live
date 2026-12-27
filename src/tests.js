const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const assert = require('assert');
const { pathToFileURL } = require('url');
const WebSocket = require('ws');
const bcrypt = require('bcryptjs');

// Isolate test storage and JWT secret BEFORE importing app modules
const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krickbuzz-test-'));
process.env.DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_ephemeral_secret_value_123456';

const storage = require('./storage');
const { createApp } = require('./app');
const { setupWebSocketServer } = require('./websockets/websocketServer');
const simulatorService = require('./services/simulator.service');
const matchProcessor = require('./services/matchProcessor.service');
const predictionService = require('./services/prediction.service');
const overSummaryService = require('./services/overSummary.service');
const aiService = require('./services/ai.service');
const { setRefreshCookie } = require('./utils/cookies');
const { isOriginAllowed } = require('./config/cors');
const { resetChatRateLimits } = require('./routes/chat.routes');
const { resetAuthRateLimits } = require('./routes/auth.routes');

const results = [];

async function runTest(name, expected, fn) {
  try {
    const actual = await fn();
    results.push({ name, expected, actual: actual || expected, status: 'PASS' });
    console.log(`✓ [PASS] ${name}`);
  } catch (err) {
    results.push({ name, expected, actual: err.message, status: 'FAIL' });
    console.error(`✗ [FAIL] ${name}: ${err.message}`);
    throw err;
  }
}

function connectWs(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const messages = [];
    ws.on('message', (raw) => {
      messages.push(JSON.parse(raw.toString()));
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

async function waitForCondition(predicate, timeoutMs = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

function extractCookie(setCookieHeader, name) {
  if (!setCookieHeader) return null;
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const raw of list) {
    const parts = raw.split(';')[0].split('=');
    if (parts[0].trim() === name) {
      return `${name}=${parts.slice(1).join('=')}`;
    }
  }
  return null;
}

async function runAllTests() {
  console.log(`--- STARTING KRICKBUZZ VERIFICATION SUITE (DATA_DIR=${testDataDir}) ---`);
  storage.initStorage();

  const app = createApp();
  const server = http.createServer(app);
  const wss = setupWebSocketServer(server);

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}`;
  const wsUrl = `ws://localhost:${port}/ws`;

  let fanToken = '';
  let fan2Token = '';
  let adminToken = '';
  let fanCookie = '';

  try {
    await runTest(
      '1. Health endpoint',
      'GET /api/health returns 200 with status ok',
      async () => {
        const res = await fetch(`${baseUrl}/api/health`);
        const data = await res.json();
        assert.strictEqual(res.status, 200);
        assert.strictEqual(data.status, 'ok');
        return `HTTP ${res.status}, status=${data.status}`;
      }
    );

    await runTest(
      '2. Signup, login, role=fan enforcement & HttpOnly refresh cookie',
      'Signup forces role=fan even if role=admin sent, omits password, sets HttpOnly cookie',
      async () => {
        resetAuthRateLimits();
        const email = `fan1_${Date.now()}@example.com`;
        const res = await fetch(`${baseUrl}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: 'password123', name: 'Fan One', role: 'admin' })
        });
        const signupData = await res.json();
        assert.strictEqual(res.status, 201);
        assert(signupData.token);
        assert.strictEqual(signupData.refreshToken, undefined);
        assert.strictEqual(signupData.user.role, 'fan');
        assert.strictEqual(signupData.user.password, undefined);

        const setCookie = res.headers.get('set-cookie');
        assert(setCookie && setCookie.includes('HttpOnly') && setCookie.includes('SameSite=Lax'));

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: 'password123' })
        });
        const loginData = await loginRes.json();
        assert.strictEqual(loginRes.status, 200);
        fanToken = loginData.token;
        fanCookie = extractCookie(loginRes.headers.get('set-cookie'), 'krikbuzz_rt');
        assert(fanCookie);

        const res2 = await fetch(`${baseUrl}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: `fan2_${Date.now()}@example.com`, password: 'password123', name: 'Fan Two' })
        });
        const d2 = await res2.json();
        assert.strictEqual(res2.status, 201);
        fan2Token = d2.token;
        return 'Signup=201 (role=fan, HttpOnly cookie), Login=200';
      }
    );

    await runTest(
      '3. Refresh-token rotation, reuse detection, and logout revocation',
      'Refresh rotates token; reuse triggers family revocation (401); logout revokes token',
      async () => {
        const oldCookie = fanCookie;
        const r1 = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: oldCookie }
        });
        const d1 = await r1.json();
        assert.strictEqual(r1.status, 200);
        const newCookie = extractCookie(r1.headers.get('set-cookie'), 'krikbuzz_rt');
        assert(newCookie && newCookie !== oldCookie);

        const reuseRes = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: oldCookie }
        });
        assert.strictEqual(reuseRes.status, 401);

        const postReuse = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: newCookie }
        });
        assert.strictEqual(postReuse.status, 401);

        const freshLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: d1.user.email, password: 'password123' })
        });
        const freshCookie = extractCookie(freshLogin.headers.get('set-cookie'), 'krikbuzz_rt');
        fanToken = (await freshLogin.json()).token;

        const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: { Cookie: freshCookie }
        });
        assert.strictEqual(logoutRes.status, 200);

        const afterLogout = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: freshCookie }
        });
        assert.strictEqual(afterLogout.status, 401);
        return 'Rotation=200, Reuse=401, PostLogoutRefresh=401';
      }
    );

    await runTest(
      '4. Access-token validation & Admin-only simulator RBAC',
      'Missing/invalid token=401; /me=200; Fan on /simulate=403; Admin=200',
      async () => {
        const r1 = await fetch(`${baseUrl}/api/matches`);
        assert.strictEqual(r1.status, 401);
        const r2 = await fetch(`${baseUrl}/api/matches`, {
          headers: { Authorization: 'Bearer invalid.jwt.token' }
        });
        assert.strictEqual(r2.status, 401);
        const me = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${fanToken}` }
        });
        assert.strictEqual(me.status, 200);

        const fanSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ action: 'ball' })
        });
        assert.strictEqual(fanSim.status, 403);

        const adminEmail = `admin_${Date.now()}@example.com`;
        const users = storage.getUsers();
        users.push({
          id: 'usr_test_admin',
          email: adminEmail,
          password: await bcrypt.hash('adminpass123', 10),
          name: 'Test Admin',
          role: 'admin',
          createdAt: new Date().toISOString()
        });
        storage.saveUsers(users);

        const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: adminEmail, password: 'adminpass123' })
        });
        adminToken = (await adminLogin.json()).token;

        const adminSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ action: 'stop' })
        });
        assert.strictEqual(adminSim.status, 200);
        return 'Unauth=401, Me=200, FanSim=403, AdminSim=200';
      }
    );

    await runTest(
      '5. Delivery outcome validation & cricket scoring boundaries',
      'Validates dot/single/four/six/wicket/wide/noball, 6th ball rotation, innings transition & demo reset; rejects malformed outcomes',
      async () => {
        // Malformed outcome rejection
        assert.throws(() => matchProcessor.validateOutcome({ type: 'invalid_type', runs: 1 }));
        assert.throws(() => matchProcessor.validateOutcome({ type: 'four', runs: 5 }));
        assert.throws(() => matchProcessor.validateOutcome({ type: 'dot', runs: -1 }));
        assert.throws(() => matchProcessor.validateOutcome({ type: 'wide', runs: 0 }));

        // Prediction before ball 1 (0.0 -> over 1 is next eligible)
        const pOver1 = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' })
        });
        assert.strictEqual(pOver1.status, 201);

        // Over 1: dot, single, four, six, wide, noball, wicket, dot (6 legal + 2 illegal)
        const d1 = simulatorService.generateNextBall('demo', { runs: 0, type: 'dot', text: 'Dot' });
        const d2 = simulatorService.generateNextBall('demo', { runs: 1, type: 'single', text: 'Single' });
        const d3 = simulatorService.generateNextBall('demo', { runs: 4, type: 'four', text: 'Four' });
        const d4 = simulatorService.generateNextBall('demo', { runs: 6, type: 'six', text: 'Six' });
        const d5 = simulatorService.generateNextBall('demo', { runs: 1, type: 'wide', text: 'Wide' });
        const d6 = simulatorService.generateNextBall('demo', { runs: 2, type: 'noball', text: 'No-ball + 1' });

        // During over 1 in progress: predicting over 1 or over 3 must fail; only over 2 is eligible
        const inProgressLock = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' })
        });
        assert.strictEqual(inProgressLock.status, 400);

        const futureReject = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ innings: 1, over: 5, bucket: '6-10' })
        });
        assert.strictEqual(futureReject.status, 400);

        const d7 = simulatorService.generateNextBall('demo', { runs: 0, type: 'wicket', text: 'Wicket' });
        const d8 = simulatorService.generateNextBall('demo', { runs: 0, type: 'dot', text: '6th legal ball' });

        assert.deepStrictEqual([d1.seq, d2.seq, d3.seq, d4.seq, d5.seq, d6.seq, d7.seq, d8.seq], [1, 2, 3, 4, 5, 6, 7, 8]);
        assert.strictEqual(d5.over, '0.4', 'Wide must not increment overs');
        assert.strictEqual(d6.over, '0.4', 'No-ball must not increment overs');
        assert.strictEqual(d8.over, '1.0', '6th legal ball completes over 1');

        const m = storage.getMatch('demo');
        assert.strictEqual(m.runs, 14);
        assert.strictEqual(m.extras, 2); // 1 wide + 1 noball
        assert.strictEqual(m.wickets, 1);
        assert.strictEqual(m.legalBalls, 6);
        assert.strictEqual(m.bowler, 'Josh Hazlewood', 'Bowler rotates after over 1');

        // Over 1 scored 14 runs -> bucket 11+ -> Fan One gets 10 pts
        const lb1 = predictionService.getLeaderboard('demo');
        assert.strictEqual(lb1[0].points, 10);

        // Out-of-order / duplicate sequence protection
        assert.throws(() => storage.saveBall('demo', { seq: 8, matchId: 'demo' }));

        // Verify innings transition & demo reset on an isolated synthetic match + demo
        const matches = storage.getMatches();
        matches.push({
          ...storage.createDefaultDemoMatch(),
          id: 'sim_transition',
          wickets: 9,
          runs: 99,
          legalBalls: 5,
          overs: '0.5'
        });
        storage.saveMatches(matches);
        simulatorService.generateNextBall('sim_transition', { runs: 0, type: 'wicket', text: '10th wicket' });
        const afterInn1 = storage.getMatch('sim_transition');
        assert.strictEqual(afterInn1.currentInnings, 2);
        assert.strictEqual(afterInn1.target, 100);
        assert.strictEqual(afterInn1.runs, 0);

        // Complete innings 2 chase -> match completes cleanly
        storage.updateMatch('sim_transition', { runs: 99 });
        simulatorService.generateNextBall('sim_transition', { runs: 1, type: 'single', text: 'Winning run' });
        assert.strictEqual(storage.getMatch('sim_transition').status, 'completed');

        // Verify demo resets cleanly after innings 2 completion while preserving monotonic seq
        const demoMatches = storage.getMatches().map((item) =>
          item.id === 'demo' ? { ...item, currentInnings: 2, target: 50, runs: 49, wickets: 2 } : item
        );
        storage.saveMatches(demoMatches);
        const resetBall = simulatorService.generateNextBall('demo', { runs: 1, type: 'single', text: 'Demo chase win' });
        const demoAfterReset = storage.getMatch('demo');
        assert.strictEqual(demoAfterReset.status, 'live');
        assert.strictEqual(demoAfterReset.currentInnings, 1);
        assert.strictEqual(demoAfterReset.runs, 0);
        assert.strictEqual(resetBall.seq, 9, 'seq continues monotonically across demo reset');

        return 'All delivery types, over/innings transitions, demo reset & seq=9 verified';
      }
    );

    await runTest(
      '6. Prediction locking, duplicate rejection, and idempotent scoring',
      'Only next eligible over allowed; duplicate=409; scoring 10/3/0 runs once',
      async () => {
        // Fresh demo match state after reset: currentInnings=1, legalBalls=0, nextEligibleOver=1
        const p1 = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' })
        });
        assert.strictEqual(p1.status, 201);

        const dup = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' })
        });
        assert.strictEqual(dup.status, 409);

        const p2 = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan2Token}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' })
        });
        assert.strictEqual(p2.status, 201);

        // Complete over 1 with 8 runs (4 + 2 + 1 + 1 + 0 + 0)
        simulatorService.generateNextBall('demo', { runs: 4, type: 'four', text: 'Four' });
        simulatorService.generateNextBall('demo', { runs: 2, type: 'double', text: 'Two' });
        simulatorService.generateNextBall('demo', { runs: 1, type: 'single', text: 'One' });
        simulatorService.generateNextBall('demo', { runs: 1, type: 'single', text: 'One' });
        simulatorService.generateNextBall('demo', { runs: 0, type: 'dot', text: 'Dot' });
        simulatorService.generateNextBall('demo', { runs: 0, type: 'dot', text: 'Dot' });

        // Completed over 1 must now be locked
        const completedLock = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' })
        });
        assert.strictEqual(completedLock.status, 400);

        // Idempotent re-scoring returns 0
        assert.strictEqual(predictionService.scoreCompletedOver('demo', 1, 1), 0);

        const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`, {
          headers: { Authorization: `Bearer ${fanToken}` }
        });
        const lb = (await lbRes.json()).leaderboard;
        assert.strictEqual(lb[0].points, 10);
        assert.strictEqual(lb[1].points, 3);
        return 'Next-eligible enforced, Dup=409, Scored=[10,3], Idempotent=0';
      }
    );

    await runTest(
      '7. WebSocket replay beyond 500 balls, live fan-out (50 clients), and no duplicates',
      'Retains >500 balls and replays all 515 missed balls in order; 50 clients receive live event <1000ms',
      async () => {
        // Generate up to seq 520 (currently at seq 15)
        for (let i = 0; i < 505; i++) {
          simulatorService.generateNextBall('demo', { runs: 1, type: 'single', text: 'Single' });
        }
        const totalBalls = storage.getBalls('demo');
        assert.strictEqual(totalBalls.length, 520);

        // Reconnect with since=5 -> must receive ALL 515 missed balls [6..520]
        const replayClient = await connectWs(`${wsUrl}?matchId=demo&since=5`);
        await waitForCondition(() =>
          replayClient.messages.some((m) => m.type === 'connected') &&
          replayClient.messages.filter((m) => m.type === 'ball').length === 515
        );
        const replayedSeqs = replayClient.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
        assert.strictEqual(replayedSeqs[0], 6);
        assert.strictEqual(replayedSeqs[replayedSeqs.length - 1], 520);
        const connMsg = replayClient.messages.find((m) => m.type === 'connected');
        assert.strictEqual(connMsg.historyComplete, true);
        replayClient.ws.close();

        // 50 concurrent live clients
        const clients = await Promise.all(
          Array.from({ length: 50 }, () => connectWs(`${wsUrl}?matchId=demo&since=520`))
        );
        await waitForCondition(() => clients.every((c) => c.messages.some((m) => m.type === 'connected')));

        const t0 = Date.now();
        simulatorService.generateNextBall('demo', { runs: 4, type: 'four', text: 'Live boundary' });
        await waitForCondition(() =>
          clients.every((c) => c.messages.filter((m) => m.type === 'ball').length === 1)
        );
        const latencyMs = Date.now() - t0;

        for (const c of clients) {
          const balls = c.messages.filter((m) => m.type === 'ball');
          assert.strictEqual(balls.length, 1);
          assert.strictEqual(balls[0].seq, 521);
          c.ws.close();
        }
        assert(latencyMs < 1000, `Latency ${latencyMs}ms too high`);
        return `Replayed 515 balls [6..520] (historyComplete=true); 50 clients got seq=521 in ${latencyMs}ms`;
      }
    );

    await runTest(
      '8. Chat moderation, rate limiting, identity protection & WS broadcast',
      '5 msgs succeed + WS broadcast; 6th=429; abuse=422; client userId/userName ignored',
      async () => {
        resetChatRateLimits();
        const chatWs = await connectWs(`${wsUrl}?matchId=demo&since=521`);
        await waitForCondition(() => chatWs.messages.some((m) => m.type === 'connected'));

        for (let i = 1; i <= 5; i++) {
          const r = await fetch(`${baseUrl}/api/matches/demo/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
            body: JSON.stringify({ text: `Cheer ${i}`, userId: 'spoofed', userName: 'Spoofed' })
          });
          assert.strictEqual(r.status, 201);
          const d = await r.json();
          assert.strictEqual(d.chat.userName, 'Fan One');
        }

        const r6 = await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ text: 'Cheer 6' })
        });
        assert.strictEqual(r6.status, 429);

        const abuse = await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan2Token}` },
          body: JSON.stringify({ text: 'You are an idiot!' })
        });
        assert.strictEqual(abuse.status, 422);

        await waitForCondition(() => chatWs.messages.filter((m) => m.type === 'chat').length === 5);
        chatWs.ws.close();
        return '5 allowed (201), 6th=429, abuse=422, 5 WS broadcasts';
      }
    );

    await runTest(
      '9. Ask Match grounding & React SPA / API 404 separation',
      'Answers stored match score, refuses unsupported trivia, labels fallback; deep links return React SPA; /api/* unknown returns JSON 404',
      async () => {
        const currentMatch = storage.getMatch('demo');
        const r1 = await fetch(`${baseUrl}/api/matches/demo/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ question: 'What is the score?' })
        });
        const d1 = await r1.json();
        assert.strictEqual(r1.status, 200);
        assert(d1.answer.includes(`${currentMatch.runs}/${currentMatch.wickets}`));
        assert.strictEqual(d1.source, 'fallback');

        const r2 = await fetch(`${baseUrl}/api/matches/demo/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ question: 'Who won the 2011 World Cup?' })
        });
        const d2 = await r2.json();
        assert(d2.answer.toLowerCase().includes('unavailable'));

        const spaLogin = await fetch(`${baseUrl}/login`);
        const spaMatch = await fetch(`${baseUrl}/match`);
        assert((await spaLogin.text()).includes('id="root"'));
        assert((await spaMatch.text()).includes('id="root"'));

        const api404 = await fetch(`${baseUrl}/api/does-not-exist`);
        assert.strictEqual(api404.status, 404);
        const api404Json = await api404.json();
        assert.strictEqual(api404Json.success, false);
        return 'Ask Match grounded + fallback labeled; SPA deep links=200; API 404=JSON';
      }
    );

    await runTest(
      '10. React initial-load / WebSocket / Chat race-condition merge logic',
      'Older REST snapshots never overwrite newer WS balls, scoreboard, seq cursor, or live chat messages',
      async () => {
        const mergeUrl = pathToFileURL(path.join(__dirname, '../client/src/utils/mergeState.js')).href;
        const {
          advanceSeqCursor,
          mergeBalls,
          mergeMatchSnapshot,
          mergeChatMessages,
          mergeOverSummaries
        } = await import(mergeUrl);

        // Simulate WS arriving first with seq 10 & 11 while REST snapshot returns only seq 1..8
        let currentBalls = [];
        let cursor = 0;
        let currentMatch = null;

        const wsBall10 = { seq: 10, runs: 4, commentary: 'Four', commentarySource: 'fallback' };
        const wsBall11 = { seq: 11, runs: 6, commentary: 'Six', commentarySource: 'fallback' };
        const wsMatch = { id: 'demo', runs: 25, overs: '2.0' };

        currentBalls = mergeBalls(currentBalls, [wsBall10, wsBall11]);
        cursor = advanceSeqCursor(cursor, [wsBall10, wsBall11]);
        currentMatch = wsMatch;

        // Now older REST snapshot (seq 1..8, runs=15) completes late
        const restBalls = [
          { seq: 1, runs: 1 },
          { seq: 8, runs: 4 }
        ];
        const restMatch = { id: 'demo', runs: 15, overs: '1.2' };

        currentBalls = mergeBalls(currentBalls, restBalls);
        cursor = advanceSeqCursor(cursor, restBalls);
        currentMatch = mergeMatchSnapshot(currentMatch, restMatch, cursor, restBalls);

        assert.deepStrictEqual(currentBalls.map((b) => b.seq), [1, 8, 10, 11]);
        assert.strictEqual(cursor, 11, 'Sequence cursor must never move backwards');
        assert.strictEqual(currentMatch.runs, 25, 'Older REST snapshot must not overwrite newer WS scoreboard');

        // Chat race: live chat arrives before REST chat history completes
        const liveChat = [{ id: 'c_live', text: 'Live!', timestamp: '2026-12-27T15:00:05.000Z' }];
        const oldHistory = [
          { id: 'c_1', text: 'First', timestamp: '2026-12-27T15:00:01.000Z' },
          { id: 'c_live', text: 'Live!', timestamp: '2026-12-27T15:00:05.000Z' }
        ];
        const mergedChat = mergeChatMessages(liveChat, oldHistory);
        assert.deepStrictEqual(mergedChat.map((m) => m.id), ['c_1', 'c_live']);

        // OverSummary race: older REST summary (lastSeq=8) must not overwrite newer WS summary (lastSeq=11)
        const wsSummary = [{ innings: 1, overNumber: 2, lastSeq: 11, totalRuns: 10, legalBallsCount: 5 }];
        const oldRestSummary = [{ innings: 1, overNumber: 2, lastSeq: 8, totalRuns: 4, legalBallsCount: 2 }];
        const mergedSummary = mergeOverSummaries(wsSummary, oldRestSummary);
        assert.strictEqual(mergedSummary[0].lastSeq, 11);
        assert.strictEqual(mergedSummary[0].totalRuns, 10);
        return 'REST/WS, Chat & OverSummary race merges preserved newer state and cursor=11';
      }
    );

    await runTest(
      '11. Production CORS/WS origin enforcement & storage corruption surfacing',
      'Cross-origin rejected when NODE_ENV=production; corrupt JSON throws instead of returning empty data',
      async () => {
        const prevEnv = process.env.NODE_ENV;
        const prevCors = process.env.CORS_ORIGIN;
        try {
          process.env.NODE_ENV = 'production';
          process.env.CORS_ORIGIN = 'https://app.krikbuzz.example/';
          assert.strictEqual(isOriginAllowed('https://app.krikbuzz.example', 'api.example'), true);
          assert.strictEqual(isOriginAllowed('https://evil.example', 'app.krikbuzz.example'), false);
          assert.strictEqual(isOriginAllowed('https://app.krikbuzz.example', 'app.krikbuzz.example'), true);

          // Cross-site production refresh cookie must use SameSite=None; Secure
          let prodCookie = '';
          setRefreshCookie({ setHeader: (_k, v) => { prodCookie = v; } }, 'tok123', 7);
          assert(prodCookie.includes('SameSite=None') && prodCookie.includes('Secure') && prodCookie.includes('HttpOnly'));
        } finally {
          process.env.NODE_ENV = prevEnv;
          process.env.CORS_ORIGIN = prevCors;
        }

        // Verify VITE_API_BASE_URL production vs local dev proxy URL builders
        const apiUrlsHref = pathToFileURL(path.join(__dirname, '../client/src/utils/apiUrls.js')).href;
        const { buildApiUrl, buildWsUrl } = await import(apiUrlsHref);
        assert.strictEqual(buildApiUrl('/api/matches', '', false), '/api/matches');
        assert.strictEqual(
          buildWsUrl('demo', 12, '', false, { protocol: 'http:', host: 'localhost:5173' }),
          'ws://localhost:5173/ws?matchId=demo&since=12'
        );
        assert.strictEqual(
          buildApiUrl('/api/matches', 'https://krikbuzz-live-hkkb.onrender.com/', true),
          'https://krikbuzz-live-hkkb.onrender.com/api/matches'
        );
        assert.strictEqual(
          buildWsUrl('demo', 12, 'https://krikbuzz-live-hkkb.onrender.com/', true),
          'wss://krikbuzz-live-hkkb.onrender.com/ws?matchId=demo&since=12'
        );

        // Verify corrupt JSON throws rather than silently returning []
        const usersPath = path.join(testDataDir, 'users.json');
        const originalUsers = fs.readFileSync(usersPath, 'utf8');
        try {
          fs.writeFileSync(usersPath, '{corrupt json', 'utf8');
          assert.throws(() => storage.getUsers(), /Storage read error/);
        } finally {
          fs.writeFileSync(usersPath, originalUsers, 'utf8');
        }
        return 'Prod CORS rejected evil origin; corrupt JSON threw Storage read error';
      }
    );

    await runTest(
      '12. OverByOverSummary: normal, wides, no-balls, byes, leg-byes, wicket+runs/extras, incomplete, innings & WS',
      'All 11 OverByOverSummary cricket grouping, scoring, and WebSocket update invariants hold',
      async () => {
        // Create a dedicated match for exact over-by-over scenarios
        const matches = storage.getMatches();
        matches.push({
          ...storage.createDefaultDemoMatch(),
          id: 'over_summary_test',
          matchRound: 1,
          currentInnings: 1
        });
        storage.saveMatches(matches);

        const wsClient = await connectWs(`${wsUrl}?matchId=over_summary_test&since=0`);
        await waitForCondition(() => wsClient.messages.some((m) => m.type === 'connected'));

        // Over 1: Normal 6-ball over (1, 4, 0, 2, 1, 0) = 8 runs, 0 wickets
        const over1Outcomes = [
          { runs: 1, type: 'single' },
          { runs: 4, type: 'four' },
          { runs: 0, type: 'dot' },
          { runs: 2, type: 'double' },
          { runs: 1, type: 'single' },
          { runs: 0, type: 'dot' }
        ];
        for (const o of over1Outcomes) simulatorService.generateNextBall('over_summary_test', o);

        // Over 2: Wide before ball 1, wide between legal 1 & 2, no-ball+4 between legal 2 & 3,
        //         2B (bye), 1LB (leg-bye), wicket+1 run, wide+wicket, dot (6th legal ball)
        const over2Outcomes = [
          { runs: 1, type: 'wide' },                  // extra before legal 1 (WD)
          { runs: 1, type: 'single' },                // legal 1
          { runs: 1, type: 'wide' },                  // extra between 1 & 2 (WD)
          { runs: 2, type: 'bye' },                   // legal 2 (2B)
          { runs: 5, type: 'noball' },                // extra between 2 & 3 (NB+4)
          { runs: 1, type: 'legbye' },                // legal 3 (1LB)
          { runs: 1, type: 'wicket' },                // legal 4 (W+1)
          { runs: 1, type: 'wide', isWicket: true },  // extra + wicket (WD+W)
          { runs: 2, type: 'double' },                // legal 5
          { runs: 0, type: 'dot' }                    // legal 6 -> completes Over 2
        ];
        for (const o of over2Outcomes) simulatorService.generateNextBall('over_summary_test', o);

        // Over 3 (Incomplete): wide + 2 legal balls -> 3 timeline items + 4 pending slots
        simulatorService.generateNextBall('over_summary_test', { runs: 1, type: 'wide' });
        simulatorService.generateNextBall('over_summary_test', { runs: 4, type: 'four' });
        simulatorService.generateNextBall('over_summary_test', { runs: 2, type: 'double' });

        // Force transition to Innings 2 and bowl 1 ball in Innings 2 Over 1 to test separate innings grouping
        storage.updateMatch('over_summary_test', {
          currentInnings: 2,
          battingTeam: 'Australia',
          bowlingTeam: 'India',
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          overs: '0.0',
          extras: 0,
          target: 100
        });
        simulatorService.generateNextBall('over_summary_test', { runs: 6, type: 'six' });

        await waitForCondition(() => wsClient.messages.filter((m) => m.type === 'ball').length === 20);
        const wsBalls = wsClient.messages.filter((m) => m.type === 'ball');
        // Verify no duplicate seqs over WS and each carries authoritative overSummary
        const wsSeqs = wsBalls.map((b) => b.seq);
        assert.strictEqual(new Set(wsSeqs).size, 20);
        assert(wsBalls[wsBalls.length - 1].overSummary, 'WS ball must include overSummary');
        wsClient.ws.close();

        // Fetch REST /balls endpoint and verify authoritative overSummaries
        const ballsRes = await fetch(`${baseUrl}/api/matches/over_summary_test/balls?since=0`, {
          headers: { Authorization: `Bearer ${fanToken}` }
        });
        const ballsPayload = await ballsRes.json();
        const summaries = ballsPayload.overSummaries;
        assert.strictEqual(summaries.length, 4, 'Expected Inn1 Ov1, Inn1 Ov2, Inn1 Ov3, Inn2 Ov1');

        const [inn1Ov1, inn1Ov2, inn1Ov3, inn2Ov1] = summaries;

        // 1. Normal 6-ball over
        assert.strictEqual(inn1Ov1.innings, 1);
        assert.strictEqual(inn1Ov1.overNumber, 1);
        assert.strictEqual(inn1Ov1.isComplete, true);
        assert.strictEqual(inn1Ov1.legalBallsCount, 6);
        assert.strictEqual(inn1Ov1.totalRuns, 8);
        assert.strictEqual(inn1Ov1.wickets, 0);
        assert.deepStrictEqual(inn1Ov1.timeline.map((t) => t.label), ['1', '4', '0', '2', '1', '0']);

        // 2-7 & 11. Complex over with wide before legal 1, wide/noball between, bye, legbye, wicket+runs, wide+wicket
        assert.strictEqual(inn1Ov2.innings, 1);
        assert.strictEqual(inn1Ov2.overNumber, 2);
        assert.strictEqual(inn1Ov2.isComplete, true);
        assert.strictEqual(inn1Ov2.legalBallsCount, 6);
        assert.strictEqual(inn1Ov2.totalRuns, 15); // 1+1+1+2+5+1+1+1+2+0 = 15
        assert.strictEqual(inn1Ov2.wickets, 2);    // wicket+1 and wide+wicket
        assert.strictEqual(inn1Ov2.extras.wide, 3);
        assert.strictEqual(inn1Ov2.extras.noball, 1);
        assert.strictEqual(inn1Ov2.extras.bye, 2);
        assert.strictEqual(inn1Ov2.extras.legbye, 1);
        assert.strictEqual(inn1Ov2.extras.total, 7);
        assert.deepStrictEqual(
          inn1Ov2.timeline.map((t) => t.label),
          ['WD', '1', 'WD', '2B', 'NB+4', '1LB', 'W+1', 'WD+W', '2', '0']
        );

        // 8. Incomplete current over: 1 wide + 2 legal + 4 pending
        assert.strictEqual(inn1Ov3.isComplete, false);
        assert.strictEqual(inn1Ov3.legalBallsCount, 2);
        assert.strictEqual(inn1Ov3.totalRuns, 7);
        assert.strictEqual(inn1Ov3.timeline.length, 7);
        assert.deepStrictEqual(
          inn1Ov3.timeline.map((t) => (t.kind === 'pending' ? `P${t.legalPosition}` : t.label)),
          ['WD', '4', '2', 'P3', 'P4', 'P5', 'P6']
        );

        // 9. Separate innings grouping
        assert.strictEqual(inn2Ov1.innings, 2);
        assert.strictEqual(inn2Ov1.overNumber, 1);
        assert.strictEqual(inn2Ov1.totalRuns, 6);
        assert.strictEqual(inn2Ov1.legalBallsCount, 1);
        assert.strictEqual(inn2Ov1.timeline.filter((t) => t.kind === 'pending').length, 5);

        return 'All 11 OverByOverSummary scenarios & WS updates verified';
      }
    );

    await runTest(
      '13. Proxy IP rate-limit isolation, bounded ball retention, AI metadata & player Ask Match',
      'X-Forwarded-For isolates auth buckets; MAX_RETAINED_BALLS reports historyComplete correctly; AI payload & player queries accurate',
      async () => {
        // A. Proxy trust per-IP isolation on auth login rate limiter (max 30 / 60s per IP:path)
        resetAuthRateLimits();
        for (let i = 0; i < 30; i++) {
          const r = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
            body: JSON.stringify({ email: 'nobody@example.com', password: 'wrongpassword' })
          });
          assert.strictEqual(r.status, 401);
        }
        const ip1Blocked = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
          body: JSON.stringify({ email: 'nobody@example.com', password: 'wrongpassword' })
        });
        assert.strictEqual(ip1Blocked.status, 429, 'Same client IP must hit 429');

        const ip2Allowed = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' },
          body: JSON.stringify({ email: 'nobody@example.com', password: 'wrongpassword' })
        });
        assert.strictEqual(ip2Allowed.status, 401, 'Different X-Forwarded-For IP must not be blocked by IP1');
        resetAuthRateLimits();

        // B. Bounded ball retention & historyComplete semantics
        const prevMax = process.env.MAX_RETAINED_BALLS;
        try {
          process.env.MAX_RETAINED_BALLS = '10';
          const matches = storage.getMatches();
          matches.push({ ...storage.createDefaultDemoMatch(), id: 'retention_test' });
          storage.saveMatches(matches);

          for (let i = 0; i < 15; i++) {
            simulatorService.generateNextBall('retention_test', { runs: 1, type: 'single' });
          }
          const retained = storage.getBalls('retention_test');
          assert.strictEqual(retained.length, 10);
          assert.strictEqual(retained[0].seq, 6);

          const partialWs = await connectWs(`${wsUrl}?matchId=retention_test&since=2`);
          await waitForCondition(() => partialWs.messages.some((m) => m.type === 'connected'));
          const partialConn = partialWs.messages.find((m) => m.type === 'connected');
          assert.strictEqual(partialConn.earliestSeq, 6);
          assert.strictEqual(partialConn.historyComplete, false);
          partialWs.ws.close();

          const completeWs = await connectWs(`${wsUrl}?matchId=retention_test&since=5`);
          await waitForCondition(() => completeWs.messages.some((m) => m.type === 'connected'));
          const completeConn = completeWs.messages.find((m) => m.type === 'connected');
          assert.strictEqual(completeConn.historyComplete, true);
          assert.strictEqual(completeConn.replayedCount, 10);
          completeWs.ws.close();
        } finally {
          if (prevMax === undefined) delete process.env.MAX_RETAINED_BALLS;
          else process.env.MAX_RETAINED_BALLS = prevMax;
        }

        // C. AI commentary prompt payload includes extra metadata + player Ask Match fallback
        const sampleNoBall = {
          over: '1.2',
          batsman: 'Rohit Sharma',
          bowler: 'Mitchell Starc',
          runs: 5,
          batterRuns: 4,
          extras: 1,
          extraType: 'noball',
          deliveryType: 'noball',
          isLegal: false,
          isWicket: false,
          isWide: false,
          isNoBall: true,
          isBye: false,
          isLegBye: false,
          scoreboard: { runs: 12, wickets: 0, overs: '1.2' },
          description: 'No-ball boundary'
        };
        const payload = aiService.buildCommentaryPromptPayload(sampleNoBall);
        assert.strictEqual(payload.isNoBall, true);
        assert.strictEqual(payload.extraType, 'noball');
        assert.strictEqual(payload.batterRuns, 4);
        assert.strictEqual(payload.extras, 1);
        assert.strictEqual(payload.scoreContext, '12/0 (1.2 ov)');

        // Player-specific Ask Match query on over_summary_test (Rohit Sharma & Mitchell Starc recorded)
        const batterAsk = await fetch(`${baseUrl}/api/matches/over_summary_test/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ question: 'How many runs did Rohit Sharma score?' })
        });
        const batterData = await batterAsk.json();
        assert.strictEqual(batterAsk.status, 200);
        assert(batterData.answer.includes('Rohit Sharma') && batterData.answer.includes('run(s)'), batterData.answer);

        const bowlerAsk = await fetch(`${baseUrl}/api/matches/over_summary_test/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
          body: JSON.stringify({ question: 'How many runs did Mitchell Starc concede?' })
        });
        const bowlerData = await bowlerAsk.json();
        assert.strictEqual(bowlerAsk.status, 200);
        assert(bowlerData.answer.includes('Mitchell Starc') && bowlerData.answer.includes('overs'), bowlerData.answer);

        return 'Proxy IP isolated (429/401), retention boundary accurate, AI payload & player Q&A verified';
      }
    );

    console.log('\n--- TEST SUMMARY ---');
    console.table(results);
    console.log(`\n🎉 ALL ${results.length} TEST GROUPS PASSED! 🎉`);
  } finally {
    simulatorService.stopAllSimulations();
    wss.clients.forEach((c) => c.terminate());
    wss.close();
    server.close();
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
}

runAllTests().catch(() => {
  console.table(results);
  process.exit(1);
});
