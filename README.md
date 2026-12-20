<div align="center">

# 🗳️ PollWave

**Private-by-design polls and elections for communities.**

[![CI](https://github.com/smit080105/Poll-Platform/actions/workflows/ci.yml/badge.svg)](https://github.com/smit080105/Poll-Platform/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-63c8ae.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)

PollWave is built for housing societies, student unions, and clubs running real decisions. It separates account-based participation records from option-only ballots, and keeps turnout and results hidden until voting closes.

Organizers create shareable polls with protected registration, while database-enforced participation limits each account to one ballot per poll.

PollWave is designed to reduce direct identity-to-choice exposure in the application database. It is not a cryptographic voting system or a guarantee of anonymity against timing analysis, infrastructure logs, or a compromised server.

</div>

---
## ✨ Features

- 🔗 **Instant Shareable Links** — Every poll gets a unique short URL
- 🛡️ **Separate Participation and Ballots** — A voter account record contains no option choice; the ballot contains no voter ID
- 🔒 **Results After Poll Close** — Turnout and option totals are withheld while voting is open to reduce inference of individual choices
- ✅ **One Ballot per Account** — Enforced by a database uniqueness constraint on poll participation
- 🎯 **Decision Quorum** — Optionally require a minimum number of ballots before a result is considered a valid decision; quorum status appears only after voting closes
- 👥 **Protected Organizer Access** — Organizer registration requires a configured signup code
- 🔒 **Private Poll Links** — Published private polls require a signed-in account; drafts are organizer-only
- 📊 **Rich Dashboard** — Stats, poll management, and analytics
- 🎨 **Responsive UI** — A custom design system with smooth animations
- 🐳 **Docker Ready** — One-command deployment with Docker Compose

---

## 🏗️ Tech Stack

| Layer      | Technology                                                              |
|------------|-------------------------------------------------------------------------|
| Frontend   | React 18, React Router, Vite (route-level code splitting), Lucide icons |
| Backend    | Node.js, Express, Zod, Helmet, Pino structured logging                  |
| Database   | PostgreSQL with Prisma ORM and versioned migrations                     |
| Auth       | Short-lived JWT access tokens + rotating, revocable HTTP-only refresh cookies; bcrypt |
| Rate limit | express-rate-limit, Redis-backed when `REDIS_URL` is set                 |
| Styling    | Custom CSS design system with tokens; self-hosted IBM Plex fonts        |
| Testing    | Jest + Supertest (API), Vitest + Testing Library (UI), Playwright (e2e) |
| DevOps     | Docker, Docker Compose, Nginx + Let's Encrypt, GitHub Actions           |

---

## 📁 Project Structure

```
poll-platform/
├── .github/            # CI/CD workflows & templates
├── frontend/           # React + Vite client app
│   ├── e2e/            # Playwright end-to-end tests
│   ├── src/
│   │   ├── components/ # Reusable UI components
│   │   ├── context/    # React Context (Auth)
│   │   ├── hooks/      # Shared React hooks
│   │   ├── pages/      # Route-level pages (lazy-loaded)
│   │   ├── services/   # API client (Axios)
│   │   └── styles/     # Design system CSS
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── backend/            # Express + Prisma API server
│   ├── src/
│   │   ├── middleware/ # Auth & role guards
│   │   ├── routes/     # API route handlers
│   │   └── utils/      # Validators & helpers
│   ├── prisma/         # Database schema & migrations
│   ├── openapi.json    # API contract (served at /api/openapi.json)
│   └── package.json
├── docker/             # Docker configuration
│   ├── Dockerfile.frontend
│   ├── Dockerfile.backend
│   ├── docker-compose.yml
│   ├── docker-compose.dev.yml
│   └── nginx.conf
├── scripts/            # Database backup & cleanup utilities
├── .gitignore
├── CONTRIBUTING.md
├── LICENSE
├── README.md
├── SECURITY.md
└── package.json        # Root workspace scripts
```

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** ≥ 20
- **npm** ≥ 9
- **PostgreSQL** (or Docker Compose for a local PostgreSQL instance)
- **Docker** & **Docker Compose** (for the included database and containerized workflows)

### Local Development

```bash
# 1. Clone the repo
git clone https://github.com/smit080105/Poll-Platform.git
cd poll-platform

# 2. Install all dependencies from the lockfiles
npm run install:all

# 3. Start the local PostgreSQL database
docker compose -f docker/docker-compose.dev.yml up -d postgres

# 4. Set up the backend environment
cp backend/.env.example backend/.env

# 5. Initialize the database
npm run db:push

# 6. Start both servers
npm run dev
```

The frontend will be available at **http://localhost:5173** and the API at **http://localhost:5000**.
To create organizer accounts, set `ORGANIZER_SIGNUP_CODE` in `backend/.env`; leave it empty to disable organizer registration. The development Docker Compose stack uses `pollwave-dev-organizer` by default.

For existing databases, use `npm run db:migrate` to apply pending migrations. The migration that separates account participation from option-only ballots intentionally discards the old user-to-option mapping; after upgrade, you can still enforce one ballot per account and calculate aggregate results, but cannot retrieve which historical option a given account selected.
The quorum migration adds an optional minimum-ballot threshold to polls. Existing polls keep quorum disabled; configure a threshold when creating a poll to include decision validity in the closed-poll results and CSV export.

### Docker Deployment

```bash
# Production (with PostgreSQL)
cp docker/.env.example docker/.env
# Replace the placeholder values before deploying.
docker compose --env-file docker/.env -f docker/docker-compose.yml up --build

# Development (with hot reload)
docker compose -f docker/docker-compose.dev.yml up --build
```

Set a strong `ORGANIZER_SIGNUP_CODE` in `docker/.env` to enable organizer registration; organizer registrations stay disabled if it is empty.
Set `CLIENT_URL` in `docker/.env` to the public frontend origin. The frontend uses same-origin `/api` routes through Nginx.

### Production HTTPS

The production Compose stack uses Let's Encrypt and terminates TLS in Nginx.

1. Point the public `DOMAIN` DNS record to the server.
2. Allow inbound TCP ports `80` and `443`.
3. Copy `docker/.env.example` to `docker/.env` and set `DOMAIN`, `CERTBOT_EMAIL`, `CLIENT_URL`, `POSTGRES_PASSWORD`, and `JWT_SECRET`. Generate `JWT_SECRET` with `openssl rand -hex 32`; keep it out of source control and logs.
4. Start the stack:

```bash
docker compose --env-file docker/.env -f docker/docker-compose.yml up --build -d
```

Certificates and renewal state are stored in Docker volumes `certbot_conf` and `certbot_webroot`. The frontend temporarily serves a self-signed certificate until Let's Encrypt issuance succeeds. Renewal runs in the Certbot container; Nginx reloads certificates every 12 hours.

### JWT signing-key rotation

The API uses signed bearer JWTs, not separate static API keys. The active `JWT_SECRET` signs new 24-hour tokens. To rotate it without interrupting existing sessions, generate a new secret, set `JWT_PREVIOUS_SECRETS` to the current secret, and replace `JWT_SECRET` with the new one. Restart the backend so new tokens use the new key; both keys will validate tokens during the overlap. After 24 hours, remove the old value from `JWT_PREVIOUS_SECRETS` and restart again. Keep secrets in the deployment environment or a secret manager, not in the repository. Production startup rejects signing keys shorter than 32 bytes.

### Browser session security

The API uses short-lived in-memory access tokens and revocable HTTP-only refresh cookies. Refresh sessions expire after seven days and are rotated whenever an access token is renewed. Logout revokes the current refresh session. Browser storage no longer contains authentication tokens.

### Database migrations and existing deployments

Production startup applies checked-in Prisma migrations before starting the API. New databases are created by the initial migration and updated in order. Back up an existing database before upgrading.

For a database previously created with `prisma db push`, back it up and verify its tables, columns, indexes, and foreign keys match [`20261021000000_initial_baseline/migration.sql`](backend/prisma/migrations/20261021000000_initial_baseline/migration.sql). Mark the baseline as applied once, before starting the new Compose stack:

```bash
docker compose --env-file docker/.env -f docker/docker-compose.yml run --build --rm migrate npx prisma migrate resolve --applied 20261021000000_initial_baseline
```

Then start the stack normally:

```bash
docker compose --env-file docker/.env -f docker/docker-compose.yml up --build
```

The second migration adds unique share IDs to existing polls. Do not mark the baseline as applied to an empty or structurally different database; inspect and reconcile it first. The Compose migration service runs `migrate deploy` automatically after this one-time baseline step. `db:push` remains available for local development and should not be used for production releases.

The database-integrity migration constrains roles, poll types, and statuses to values supported by the application. If an existing database contains other values, migration stops with an explicit error; reconcile those records before retrying.

### Production scaling

- Public and organizer poll lists use server-side pagination (`page` and `limit`, with a default of 50 and a maximum of 100). Responses include `X-Total-Count`, `X-Page`, and `X-Page-Size`.
- The production Compose stack includes Redis so API replicas share rate-limit counters instead of enforcing limits independently per process.
- Database indexes cover organizer dashboards, public poll discovery, participation, ballot totals, and audit lookups. Apply migrations before horizontally scaling API replicas.
- The API limits JSON bodies to 32 KB and adds HTTP request, header, and keep-alive timeouts. `/api/health` remains suitable for container health checks and load-balancer probes.

### API reference

The API publishes its OpenAPI 3.1 document at `/api/openapi.json`. The contract includes auth, poll, vote, account export/deletion, health, and metrics endpoints. Bearer-authenticated routes use the short-lived access token returned by login or refresh.

### Operations and configuration

The backend validates required environment variables and URL/port formats before listening. `DATABASE_URL` must be a PostgreSQL URL and `JWT_SECRET` is required; production JWT keys must be at least 32 bytes. `CLIENT_URL` accepts comma-separated HTTP(S) origins. `REDIS_URL`, when provided, must use `redis://` or `rediss://`.

Request metrics are available at `/api/metrics` (JSON) and `/api/metrics/prometheus` (Prometheus text). In production these endpoints are hidden unless `METRICS_TOKEN` is configured; when configured, send it as `Authorization: Bearer <token>`. Generate a random token with at least 32 bytes. The metrics include process memory/uptime and bounded route/status request counts and response-time totals.

### Account data and retention

Signed-in users can export their account data with `GET /api/auth/me/export`. Account deletion uses `DELETE /api/auth/me` with the current password. Organizers must delete all their polls first; participation records are removed with the account, while option-only ballots remain so poll totals are preserved. Ballot choices are never included in the export because they are not linked to participant accounts.

Expired refresh sessions and expired password/verification tokens are cleaned on startup and periodically. Audit history is retained indefinitely by default. Set `AUDIT_LOG_RETENTION_DAYS` to a positive number (up to 3650) to enable deletion of older audit entries, and tune `DATA_CLEANUP_INTERVAL_HOURS` (1–168) for the cleanup schedule. Back up the database before enabling audit-log pruning.

For production Compose deployments, `npm run db:backup` runs `pg_dump` inside the PostgreSQL container and writes a timestamped custom-format dump to the ignored `backups/` directory. Schedule it with the host's task scheduler and copy the protected dump to independent encrypted storage. The command requires the production Compose stack to be running and `docker/.env` to be present. Validate restoration drills separately against a non-production database.

---

## 🔧 Available Scripts

Run from the project root:

| Command                   | Description                          |
|---------------------------|--------------------------------------|
| `npm run dev`             | Start frontend & backend concurrently|
| `npm run dev:frontend`    | Start frontend only (Vite)           |
| `npm run dev:backend`     | Start backend only (nodemon)         |
| `npm run build`           | Build the frontend for production    |
| `npm test`                | Run backend unit tests (Jest)        |
| `npm run test:frontend`   | Run frontend unit tests (Vitest)     |
| `npm run test:all`        | Run backend and frontend unit tests  |
| `npm run check`           | Lint, run all unit tests, and build — run before opening a PR |
| `npm run install:all`     | Install root, frontend, and backend dependencies from lockfiles |
| `npm run clean`           | Remove generated dependencies and frontend build output |
| `npm run db:push`         | Push Prisma schema to database       |
| `npm run db:migrate`      | Apply checked-in Prisma migrations   |
| `npm run db:studio`       | Open Prisma Studio                   |
| `npm run db:backup`       | Write a custom-format PostgreSQL dump under `backups/` |
| `npm run docker:up`       | Start production Docker stack        |
| `npm run docker:dev`      | Start development Docker stack       |
| `npm run docker:down`     | Stop Docker stack                    |

Run `npm test` for backend unit tests. Run `npm run lint` to lint both frontend and backend code. CI also audits frontend and backend production dependencies, validates the Prisma schema, runs backend integration tests against PostgreSQL, builds the frontend, and builds both Docker images.
Backend integration tests require a migrated PostgreSQL database and a running API; run them with `cd backend && npm run test:integration`.

---

## 📝 API Endpoints

| Method | Endpoint                  | Auth     | Description             |
|--------|---------------------------|----------|-------------------------|
| POST   | `/api/auth/register`      | —        | Register a new user     |
| POST   | `/api/auth/login`         | —        | Log in                  |
| GET    | `/api/auth/me`            | Bearer   | Get current user        |
| POST   | `/api/polls`              | Organizer| Create a poll           |
| GET    | `/api/polls`              | Organizer| List organizer's polls  |
| GET    | `/api/polls/public`       | —        | List active public polls|
| GET    | `/api/polls/s/:shortId`   | Conditional | Get a published poll by short ID; private polls require sign-in |
| POST   | `/api/polls/:id/publish`  | Organizer| Publish a draft poll    |
| POST   | `/api/votes/:pollId`      | Bearer   | Submit a vote           |
| GET    | `/api/votes/:pollId/results` | Conditional | Get aggregate results after a poll closes; private polls require sign-in, drafts are organizer-only |
| GET    | `/api/health`             | —        | Health check            |

---

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

---

## 🔐 Security

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md) rather than opening a public issue.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
