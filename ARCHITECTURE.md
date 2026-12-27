# Krikbuzz Live — Architecture & Engineering Decisions

## 1. High-Level System Architecture

```mermaid
flowchart TD
    Browser["React + Vite SPA (client/src)"]
    Express["Express Server (src/app.js)"]
    Routes["Routes & Validators (src/routes, src/validators)"]
    AuthMW["Auth & RBAC Middlewares (authenticateUser, authorizeRoles)"]
    Services["Service Layer (auth, token, match, prediction, chat, ai, simulator, matchProcessor)"]
    WSM["WebSocket Manager & Server (src/websockets)"]
    Store["Atomic JSON Repository (src/storage.js -> DATA_DIR)"]
    LLM["Optional External LLM (Gemini / OpenAI)"]

    Browser -->|"REST + Bearer JWT + HttpOnly Cookie"| Express
    Browser <-->|"WS /ws?matchId=...&since=..."| WSM
    Express --> Routes --> AuthMW --> Services
    Services --> Store
    Services --> WSM
    Services -.->|"Optional async call + fallback"| LLM
```

---

## 2. React Frontend Architecture (`client/src/`)

- **`context/AuthContext.jsx` & `hooks/useAuth.js`:** Restores sessions on reload via `POST /api/auth/refresh` (HttpOnly cookie), keeping the short-lived access token in JS memory (`services/api.js`) rather than `localStorage`.
- **`services/api.js`:** Single-flight `refreshAccessToken()` lock plus `navigator.locks` and `BroadcastChannel('krikbuzz_auth')` coordinate refreshes across browser tabs so concurrent `401`s do not race single-use refresh rotation.
- **Domain Hooks & Race-Safe Merging (`utils/mergeState.js`):** `useMatch` completes the initial REST snapshot for `matchId` before `useWebSocket` opens the live stream with `?since=<lastSeq>`, and merges incoming deliveries via `mergeBalls`, `advanceSeqCursor` (monotonic, never regresses), and `mergeMatchSnapshot`. `useChat` merges history and live events via `mergeChatMessages` by message `id`. `usePredictions` and `useWebSocket` clean up listeners and sockets on unmount/match switch.
- **Presentation Components:** `Navbar`, `Scoreboard`, `OverByOverSummary` (replaces the 6-ball strip with full chronological over-by-over breakdown), `AdminControls`, `CommentaryFeed`, `PredictionPanel`, `LeaderboardPanel`, `ChatPanel`, and `AskMatchPanel`.

---

## 3. Backend Folder Structure (`src/`)

```text
src/
  server.js                   # Boot, env validation, graceful shutdown, demo simulator start
  app.js                      # Express setup, security headers, static client/dist, /api/* 404, errorHandler
  storage.js                  # Atomic temp-file-and-rename JSON persistence
  config/                     # environment.js, cors.js
  utils/                      # ApiError.js, asyncHandler.js, cookies.js, logger.js
  middlewares/                # authenticate, authorize, validate, rateLimit, error
  validators/                 # auth, match, prediction, chat, ai validators
  routes/                     # auth, match, prediction, chat, ai routes
  controllers/                # Thin HTTP controllers delegating to services
  services/                   # auth, token, match, prediction, chat, ai, overSummary, matchProcessor, simulator
  websockets/                 # websocketServer.js, websocketManager.js
  tests.js                    # Isolated automated integration & 50-client WS suite
```

---

## 4. Request Lifecycle

```mermaid
flowchart LR
    Req["Client Request"] --> CORS["CORS & JSON Parser"]
    CORS --> Val["Validator Middleware"]
    Val --> Auth["authenticateUser (JWT)"]
    Auth --> RBAC["authorizeRoles"]
    RBAC --> Ctrl["Controller (asyncHandler)"]
    Ctrl --> Svc["Service Layer"]
    Svc --> Repo["Storage Repository"]
    Repo --> Resp["JSON Response / errorHandler"]
```

---

## 5. Access & Refresh Token Lifecycle

```mermaid
sequenceDiagram
    participant U as Browser (React)
    participant A as Auth Controller / Service
    participant T as Token Service
    participant S as refresh_tokens.json

    U->>A: POST /api/auth/login
    A->>T: generateAccessToken (15m) + issueRefreshToken (7d)
    T->>S: Store SHA-256(refreshToken), familyId, expiresAt
    A-->>U: 200 { token, user } + Set-Cookie: krikbuzz_rt (HttpOnly)

    U->>A: POST /api/auth/refresh (Cookie: krikbuzz_rt)
    A->>T: rotateRefreshToken(rawToken)
    T->>S: Verify hash; if already revoked -> revoke entire family (401)
    T->>S: Mark old revoked, store replacement hash
    A-->>U: 200 { token: newAccessToken, user } + Set-Cookie: rotated krikbuzz_rt

    U->>A: POST /api/auth/logout
    A->>T: revokeRefreshToken(rawToken)
    A-->>U: Clear krikbuzz_rt cookie
```

---

## 6. Ball Simulator, Match Processor & Persistence Ordering

```mermaid
flowchart TD
    Sim["simulator.service.js (3s timer)"] -->|"outcome"| Proc["matchProcessor.service.js"]
    Proc --> Val["1. Validate Outcome & Match Live"]
    Val --> Seq["2. Assign Strictly Increasing seq"]
    Seq --> Persist["3. Atomic Write ball + match state"]
    Persist --> Score["4. Idempotent Prediction Scoring (if over complete)"]
    Score --> Broadcast["5. WebSocket Broadcast (websocketManager)"]
    Broadcast --> AI["6. Async LLM Commentary (setImmediate)"]
```

### Over-by-Over Grouping (`overSummary.service.js`)
The backend derives `overSummaries` chronologically from persisted deliveries scoped by `(matchRound, innings, overNumber)`. Legal deliveries (`dot`, runs, `bye`, `legbye`, `wicket`) consume legal positions `1..6`, while illegal deliveries (`wide`, `noball`) appear in their exact chronological spot before or between legal positions without consuming a slot. Incomplete overs append remaining `pending` positions up to `6`. Totals sum all runs and extras (`wide`, `noball`, `bye`, `legbye`) in the over, and `GET /api/matches/:id/balls`, WS `connected`, and WS `ball` events deliver these authoritative summaries to React (`mergeOverSummaries`).

### Why Persistence Must Happen Before Broadcasting
1. If a delivery were broadcast before durable storage and a client refreshed or reconnected immediately afterward (`?since=<seq>`), storage would lack the delivery that the user already saw.
2. On process crash between broadcast and disk write, the scoreboard would roll backward on restart.
3. Prediction scoring at over completion (`legalBalls % 6 === 0`) reads persisted deliveries for that over; persisting the 6th ball first guarantees the final delivery's runs are included.

### Why Replay Uses Strictly Increasing Sequence Numbers
Millisecond timestamps can collide or skew across timers, and array indices shift if historical windows are trimmed. A strictly increasing integer `seq` (`1, 2, 3, ...`) gives total ordering, exact `seq > since` cursor queries, and idempotent client/server deduplication.

---

## 7. Race-Safe WebSocket Replay & Backpressure

```mermaid
sequenceDiagram
    participant C as Reconnecting Client
    participant WM as websocketManager
    participant S as storage.js

    C->>WM: Upgrade /ws?matchId=demo&since=10
    WM->>WM: Add clientState { replaying: true, liveBuffer: [] } BEFORE reading DB
    WM->>S: getBallsSince(matchId, 10)
    Note over WM: Any concurrent live ball goes into liveBuffer
    WM-->>C: Send replayed balls (seq 11..N), update lastSentSeq = N
    WM-->>C: Drain liveBuffer where seq > lastSentSeq
    WM->>WM: Set replaying = false
    WM-->>C: Send { type: "connected", lastSeq }
```

- **Slow-consumer protection:** Before every `ws.send`, `safeSend()` checks `ws.bufferedAmount`. If it exceeds `1 MB`, the socket is closed (`1008`) so a stalled client cannot exhaust server RAM; when ready, it reconnects with `?since=<lastSeq>`.
- **Single-read registration & bounded retention:** `websocketManager.registerClient()` loads `storage.getBalls(matchId)` once and derives `earliestSeq`, `missedBalls`, and `overSummaries` from that single array. `storage.js` uses `fs.statSync` (`mtimeMs` + `size`) read caching and a round-aware `MAX_RETAINED_BALLS` cap (`2000` default) so `balls.json` stays bounded while preserving active round state and accurately reporting `earliestSeq` and `historyComplete`. `websocketServer.js` enforces `isOriginAllowed()` on `upgrade`, and `app.js` sets `trust proxy = 1` for accurate reverse-proxy IP rate limiting.

---

## 8. Predictions, Chat & AI Flows

- **Predictions:** Only the **next eligible over** (`getNextEligibleOver`) is open (`400` if already started/completed or too far ahead). Duplicate `(userId, innings, over)` returns `409`. `scoreCompletedOver` records `${innings}:${over}` in `match.scoredOvers` to prevent duplicate scoring.
- **Chat:** Sliding-window `rateLimit.middleware.js` (bounded to `maxBuckets` to avoid unbounded memory growth) enforces `5 messages / 10s` (`429`). Auth endpoints (`/signup`, `/login`, `/refresh`) are also rate-limited. `ai.service.moderateChatAsync` runs deterministic abuse/spam rules first (`422` immediately if matched), then optional LLM moderation if an API key is configured. Identity is taken exclusively from `req.user`.
- **AI:** `generateCommentaryAsync` passes full delivery metadata (`deliveryType`, `extraType`, `extras`, `batterRuns`, `isNoBall`, `isBye`, `isLegBye`, `scoreContext`) asynchronously without blocking persistence or WS broadcast. `askMatchQuestion` builds exact pre-computed match statistics (`buildGroundedContext`), supports player-specific batter/bowler queries in fallback mode, and explicitly reports `source: "fallback"` when no external LLM key is configured.

---

## 9. Scaling to 100,000 Concurrent Fans

Moving from one Node instance with JSON storage to 100,000 concurrent fans requires addressing these bottlenecks:
1. **Shared Database:** Replace JSON files with **PostgreSQL** (`balls` indexed on `(match_id, seq)` with `UNIQUE(match_id, seq)`; `predictions` with `UNIQUE(user_id, match_id, innings, over)`; `refresh_tokens` indexed on `token_hash`).
2. **Single Producer Leadership:** Run the simulator in a dedicated worker protected by a distributed lock (e.g., Redis lease or Postgres advisory lock) so only one producer assigns `seq` per match.
3. **Horizontal WebSocket Fan-out:** Run N stateless WS gateway nodes behind a Layer-7 load balancer and publish each persisted delivery once onto **Redis Pub/Sub** (or Kafka/NATS) so each gateway fans out to its local sockets.
4. **Reconnect Storm Protection:** Serve `/api/matches/:id/balls?since=` from a Redis sorted set (`ZRANGEBYSCORE` by `seq`) or read replica, with jittered exponential backoff on clients.
5. **Distributed Rate Limiting & LLM Cost Control:** Move rate limits to Redis (`INCR`/`EXPIRE`) and cache/deduplicate common Ask Match questions (`"What is the score?"`) per sequence number so 100,000 fans do not trigger 100,000 redundant LLM calls.
