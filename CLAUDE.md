# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

PollWave: private-by-design polls/elections. Monorepo with three separate npm packages, each with its own lockfile: the root (ESLint, concurrently, scripts), `frontend/` (React 18 + Vite), and `backend/` (Express + Prisma + PostgreSQL). All code is ESM (`"type": "module"`), plain JavaScript (no TypeScript). Node ≥ 20.

## Commands

Run from the repo root unless noted.

```bash
npm run install:all          # npm ci in root, frontend, backend
docker compose -f docker/docker-compose.dev.yml up -d postgres   # local DB
cp backend/.env.example backend/.env
npm run db:push              # local dev only; production uses migrations
npm run dev                  # backend :5000 (nodemon) + frontend :5173 (Vite proxies /api → :5000)

npm run lint                 # ESLint for frontend/src and backend/src (single root eslint.config.mjs)
npm test                     # backend unit tests (Jest, mocked Prisma)
npm run test:frontend        # frontend unit tests (Vitest + Testing Library, jsdom)
npm run build                # frontend production build
```

Single tests:

```bash
# Backend (Jest needs --experimental-vm-modules; use the npm script and pass a path / -t)
cd backend && npm test -- src/routes/votes.test.js
cd backend && npm test -- src/routes/polls.test.js -t "private poll"

# Frontend
cd frontend && npx vitest run src/components/PollCard.test.jsx
cd frontend && npm run test:e2e        # Playwright (chromium); starts Vite itself
```

Backend integration tests (`src/index.test.js`, `src/database.integration.test.js`) are excluded from `test:unit`. They need a migrated PostgreSQL and a running API on :5000: `cd backend && npm run test:integration`.

Schema changes: edit `backend/prisma/schema.prisma`, then add a new migration folder under `backend/prisma/migrations/` (CI runs `prisma migrate deploy` + `prisma validate`; production startup runs `migrate deploy`). Run `npm run db:generate` after schema changes.

## Architecture

### Privacy model (the core invariant)

Voting is deliberately split into two unlinked tables (see `backend/prisma/schema.prisma` and `backend/src/routes/votes.js`):

- `Participation` (userId, pollId) — unique per account/poll; enforces one ballot per account. Contains **no option**.
- `Ballot` (pollId, optionId) — the choice. Contains **no user ID**.

Vote submission runs in one transaction that takes `SELECT ... FOR UPDATE` on the `Poll` row, re-checks status/time window/duplicate/`maxVotes`, then creates both rows. Do not add any column, log line, audit metadata, or API response that links a user to an option, and don't add ordering/timestamps to `Ballot` that would allow correlation.

Results and turnout are withheld while a poll is open: `GET /api/votes/:pollId/results` returns 409 until `endDate` passes, and poll payloads strip `_count`/ballot counts for non-organizers (tests assert this). Quorum (`minimumVotes`) is only reported after close.

### Backend (`backend/src`)

- `index.js` — validates env (`utils/config.js`, zod) and JWT config, starts the HTTP server, schedules data-retention cleanup, graceful shutdown. `app.js` — the Express app (CORS from comma-separated `CLIENT_URL`, helmet CSP, global rate limit, request-id + pino logging + metrics, routes, `/api/health`, `/api/metrics`, `/api/openapi.json`). Tests import `app.js` directly.
- `routes/` — `auth.js`, `polls.js`, `votes.js`. Access control pattern: `authenticate` / `optionalAuthenticate` (`middleware/auth.js`, verify JWT and confirm the user still exists) + `roleGuard('ORGANIZER')` + `utils/pollAccess.js#canAccessPoll` (organizer always; otherwise only `ACTIVE` polls, private ones require sign-in). Inaccessible polls return 404, not 403.
- Roles: `PARTICIPANT` (default) and `ORGANIZER` (registration requires `ORGANIZER_SIGNUP_CODE`; disabled when empty). Poll status is `DRAFT` → `ACTIVE` via `/publish`; polls are addressed publicly by `shortId` (`/api/polls/s/:shortId`).
- Auth: short-lived bearer access tokens (`utils/jwt.js`, supports rotation via `JWT_PREVIOUS_SECRETS`) plus revocable, rotating HTTP-only refresh cookies stored hashed in `RefreshSession` (`utils/refreshSession.js`). Password reset / email verification tokens are stored hashed on `User`; links are logged in development (no email provider).
- `utils/audit.js#recordAuditLog` for organizer actions (failures are logged, never thrown). `utils/rateLimitStore.js` uses Redis when `REDIS_URL` is set, otherwise in-memory.
- `backend/openapi.json` is the hand-maintained API contract served at `/api/openapi.json` — update it when changing endpoints.
- Unit tests mock Prisma with `jest.unstable_mockModule('../database.js', ...)` then dynamically `await import(...)` the module under test; follow that pattern (static imports of mocked modules won't be mocked under ESM).

### Frontend (`frontend/src`)

- `services/api.js` — axios instance (`/api` base, or `VITE_API_URL`), keeps the access token **in memory only** (never localStorage) and transparently refreshes on 401 via `/auth/refresh` with a shared in-flight promise.
- `context/AuthContext.jsx` holds the user; `App.jsx` routes with `ProtectedRoute roles={[...]}` — organizers land on `/dashboard`, participants on `/home`; `/poll/:shortId` is the public voting page.
- Styling is a custom CSS design system in `styles/index.css`; use its CSS variables/tokens rather than new ad-hoc styles.

### Deployment

`docker/docker-compose.yml` (production: Postgres, Redis, a `migrate` service running `prisma migrate deploy`, backend, Nginx frontend with Let's Encrypt/Certbot TLS, same-origin `/api`). `docker-compose.dev.yml` for local hot reload. CI (`.github/workflows/ci.yml`) runs lint, frontend unit + Playwright e2e, npm audit, migrations, Prisma validate, backend unit + integration tests against Postgres, and Docker image builds.

## Conventions

- Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- Backend route handlers use async/await with try/catch and `logError(req, err, msg)`; return `{ error: string }` JSON bodies.
