# Krikbuzz Live

A mobile-first, real-time cricket match centre featuring a **React + Vite** frontend, a **layered Node.js + Express** backend, short-lived JWT access tokens with **HttpOnly refresh-token rotation**, a backend-driven T20 ball simulator (`demo`), **WebSockets with race-safe reconnect replay**, over-run fan predictions, leaderboards, moderated fan chat, and grounded AI match Q&A.

---

## 1. Product Overview

Fans open the match centre to follow live deliveries continuously, predict upcoming over run totals (`0-5`, `6-10`, `11+`), compete on the match leaderboard, chat in real time, and ask match questions answered strictly from persisted match data. The feed stays consistent across page refreshes, temporary disconnects, WebSocket drops, and server restarts.

---

## 2. Features & Implementation Status

| Feature | Status | Implementation Notes |
|---|---|---|
| React + Vite SPA (`client/`) | Implemented | Pages (`LoginPage`, `SignupPage`, `MatchPage`), `OverByOverSummary` scoreboard breakdown, custom hooks, service layer, production `client/dist` served by Express |
| Access + Refresh Token Auth | Implemented | `15m` JWT access token + `7d` HttpOnly/SameSite cookie refresh token (SHA-256 hashed in `refresh_tokens.json`), rotation + reuse family revocation |
| Role-Based Authorization | Implemented | Public signup forces `fan`; `authorizeRoles('admin')` protects `/simulate` |
| Modular Request Lifecycle | Implemented | `Route -> Validator -> Authenticate -> Authorize -> Controller -> Service -> Storage` + centralized `errorHandler` |
| Demo Ball Simulator (`demo`) | Implemented | Auto-starts on server boot, ticks every 3s, handles legal balls, wides, no-balls, T20 innings transitions |
| WebSocket Live Fan-out & Replay | Implemented | `/ws?matchId=<id>&since=<seq>` with single-read registration, race-safe replay/live buffer, origin validation, heartbeat ping/pong, 1 MB slow-consumer guard |
| Predictions & Leaderboard | Implemented | Next-eligible-over enforcement, over-start lock, `409` duplicate rejection, idempotent over scoring (`10`/`3`/`0` pts), live leaderboard refresh |
| Moderated & Rate-Limited Chat | Implemented | `5 msgs / 10s` per user (`429`), optional LLM moderation + deterministic heuristic fallback (`422`), WS broadcast, ID-based race-safe React merge |
| Nodemon Dev Stability | Implemented | [nodemon.json](./nodemon.json) watches `src/` only and ignores `data/`, `client/`, and artifacts so storage writes never restart the server |
| Grounded AI Commentary & Ask Match | Implemented | Non-blocking async commentary + grounded Ask Match (`source: "llm" \| "fallback"`) |
| Persistence | Implemented (JSON) | Atomic temp-file-and-rename JSON persistence in `DATA_DIR` with `stat`-cached reads and round-aware `MAX_RETAINED_BALLS` cap |
| Public Cloud Deployment | Ready (Manual Push Needed) | `render.yaml` and `Dockerfile` configured; not yet pushed/deployed from this environment |

---

## 3. Technology Stack

- **Frontend:** React 18, Vite 5, React Router 6, custom hooks (`useAuth`, `useMatch`, `useWebSocket`, `usePredictions`, `useChat`), native `WebSocket` and credentialed `fetch`.
- **Backend:** Node.js (`>= 18`), Express 4, `ws` 8, `jsonwebtoken` 9, `bcryptjs` 2.
- **Persistence:** Atomic JSON file repository (`src/storage.js`) in `DATA_DIR` (default `./data`).
- **AI (Optional):** Google Gemini (`GEMINI_API_KEY`) or OpenAI (`OPENAI_API_KEY`) via `fetch`, with deterministic grounded fallback (`src/services/ai.service.js`).

---

## 4. Installation & Startup Commands

### Backend + Production React Bundle (Single Server)
```bash
npm install
npm run build
npm start
```
Open `http://localhost:4000`.

### Clean Submission ZIP (Excludes `node_modules`, `data/`, `.env`, `client/dist/`)
```bash
npm run package:zip
```

### Local Development (Vite Dev Server + Express Backend)
Terminal 1 (Backend on port `4000`):
```bash
npm run dev
```
Terminal 2 (React Vite Dev Server on port `5173` with `/api` and `/ws` proxy):
```bash
npm run dev:client
```
Open `http://localhost:5173`.

---

## 5. Environment Variables & `.env.example`

Copy [`.env.example`](./.env.example) to `.env` for local overrides (never commit `.env`):

| Variable | Classification | Default | Description |
|---|---|---|---|
| `JWT_SECRET` | **Required in prod** | Ephemeral dev secret | Signing key for JWT access tokens (min 16 chars in production) |
| `NODE_ENV` | Optional | `development` | Set `production` in deployed environments (`Secure` cookies + strict `JWT_SECRET` check) |
| `PORT` | Optional | `4000` | HTTP & WebSocket server port |
| `ACCESS_TOKEN_TTL` | Optional | `15m` | Short-lived access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | Optional | `7` | Refresh token cookie & store lifetime in days |
| `DATA_DIR` | Optional | `./data` | Directory for JSON persistence files |
| `MAX_RETAINED_BALLS` | Optional | `2000` | Bounded per-match retained ball history (preserves active round & reports `earliestSeq`) |
| `CORS_ORIGIN` | Optional | Same-host (+ localhost in dev) | Comma-separated allowed cross-origins (credentialed CORS; wildcard `*` rejected) |
| `ADMIN_EMAIL` | Conditional | — | Optional admin account email seeded on startup (requires `ADMIN_PASSWORD`) |
| `ADMIN_PASSWORD` | Conditional | — | Password for `ADMIN_EMAIL` (never committed to source) |
| `ADMIN_NAME` | Optional | `Match Admin` | Display name for seeded admin account |
| `GEMINI_API_KEY` | Optional | — | Google Gemini API key (`gemini-2.0-flash`) for LLM commentary, moderation, and Ask Match |
| `OPENAI_API_KEY` | Optional | — | OpenAI API key (used if `GEMINI_API_KEY` is unset) |
| `OPENAI_MODEL` | Optional | `gpt-4o-mini` | OpenAI model override |

---

## 6. Authentication & Token Flow

1. **Signup (`POST /api/auth/signup`)** / **Login (`POST /api/auth/login`)**:
   - Public signup validates inputs, hashes the password with `bcryptjs`, and always assigns `role: "fan"`.
   - Server returns `{ "token": "<short-lived access JWT>", "user": { ... } }` (without password) and sets an `HttpOnly`, `SameSite=Lax` cookie (`krikbuzz_rt`) containing a 48-byte CSPRNG refresh token. Only the SHA-256 hash is stored in `refresh_tokens.json`.
2. **Protected Requests**:
   - React stores the access token in memory (`client/src/services/api.js`) and sends `Authorization: Bearer <token>`.
3. **Silent Refresh & Rotation (`POST /api/auth/refresh`)**:
   - On page reload or `401`, the browser sends the `HttpOnly` cookie to `/api/auth/refresh`.
   - The server verifies the token hash, revokes the old refresh token, issues a rotated refresh cookie + new access token, and detects reuse: if a revoked token is replayed, the entire token family is revoked (`401`).
4. **Logout (`POST /api/auth/logout`)**:
   - Revokes the refresh token server-side and clears the `krikbuzz_rt` cookie.

---

## 7. API Endpoints

All routes except `/api/health`, `/api/auth/signup`, `/api/auth/login`, `/api/auth/refresh`, and `/api/auth/logout` require `Authorization: Bearer <accessToken>`.

- `GET /api/health` -> `{ "status": "ok", "uptime": <sec>, "timestamp": "<iso>" }`
- `POST /api/auth/signup` -> Body `{ email, password, name }` -> `201` `{ token, user }`
- `POST /api/auth/login` -> Body `{ email, password }` -> `200` `{ token, user }`
- `POST /api/auth/refresh` -> Cookie `krikbuzz_rt` -> `200` `{ token, user }`
- `POST /api/auth/logout` -> Cookie `krikbuzz_rt` -> `200` `{ success: true, message }`
- `GET /api/auth/me` -> `200` `{ user }`
- `GET /api/matches` -> `200` `{ matches }`
- `GET /api/matches/:id/balls?since=<seq>` -> `200` `{ balls, match }`
- `POST /api/matches/:id/predictions` -> Body `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) -> `201` `{ message, prediction }` (`400` if over started, `409` if duplicate)
- `GET /api/matches/:id/predictions` -> `200` `{ predictions }` (authenticated user's picks)
- `GET /api/matches/:id/leaderboard` -> `200` `{ leaderboard }`
- `GET /api/matches/:id/chat` -> `200` `{ messages }`
- `POST /api/matches/:id/chat` -> Body `{ text }` -> `201` `{ message, chat }` (`429` >5 msgs/10s, `422` moderation block)
- `POST /api/matches/:id/ask` -> Body `{ question }` -> `200` `{ answer, source, provider?, note? }`
- `POST /api/matches/:id/simulate` (**admin only**, `403` for fans) -> Body `{ action: "start" | "stop" | "ball" }`

---

## 8. WebSocket Usage & Demo Match

Connect to `ws://<host>/ws?matchId=demo&since=<lastSeq>` (`wss://` in HTTPS production).

- On startup, `storage.initStorage()` ensures match `demo` exists and `src/server.js` starts the 3-second simulator automatically.
- Clients receive missed deliveries (`seq > since`) in ascending order, followed seamlessly by live `{ "type": "ball", "seq": ... }` events, `{ "type": "chat", ... }`, `{ "type": "leaderboard_update", ... }`, and `{ "type": "commentary_update", ... }`.

---

## 9. Testing

Run the full automated suite (isolated temp `DATA_DIR`):

```bash
npm test
```

Build the React production bundle:

```bash
npm run build
```

---

## 10. Deployment, Test Credentials & Limitations

- **Deployment:** [render.yaml](./render.yaml) and [Dockerfile](./Dockerfile) are configured for single-service Node deployment (`npm install && npm run build`, `npm start`, health check `/api/health`). No live public URL has been created from this local environment yet.
- **Test Credentials:** No hardcoded test credentials exist in source code. Sign up a fan account on `/signup` (or set `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars to seed an admin).
- **Known Limitations:**
  - Uses atomic JSON file persistence (`src/storage.js`) instead of a transactional database like PostgreSQL or MongoDB; single-instance only and resets on ephemeral container disks (such as Render Free tier) unless mounted on a persistent disk.
  - Chat and auth rate limits (`Map`) and simulator intervals reside in process memory.
  - Chat moderation uses LLM classification only when `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured; otherwise it runs deterministic heuristic rules (`source: "heuristic"`).
  - Concurrent browser-tab token refreshes are serialized client-side via Web Locks / `BroadcastChannel`; strictly single-use refresh tokens on the server will still reject independent concurrent raw token replays as reuse.
- **AI Usage Disclosure:** AI engineering assistance was used to implement, refactor, test, and document the project. Runtime AI calls are strictly optional via env keys and fall back transparently to deterministic grounded logic.
