# StagePass — Event Ticket Booking System

A full-stack **Event Ticket Booking System** built with **NestJS**, **TypeScript**, **Prisma**, **PostgreSQL 16**, **React 19**, **Vite**, and **Tailwind CSS v4**, engineered with selected **Incubyte Bee** spec-driven TDD practices (ported into `.agents/skills/` under MIT license).

> **Provisional-to-Authoritative Scope Note**: Earlier development iterations worked from provisional conversation scope recorded in [docs/requirements/assumptions.md](docs/requirements/assumptions.md). All mandatory requirements from the final Incubyte Event Ticket Booking System assessment (`eventCode` uniqueness, `DELETE /api/events/:id`, owner-only booking cancellation, `/api` route contracts, Tailwind CSS, application screenshots, verbatim `prompts/` history, and `My AI Usage`) have been implemented and verified.

---

## Architecture & Engineering Highlights

- **Backend (`backend/`)**: Modular NestJS monolith (`AuthModule`, `EventsModule`, `BookingsModule`, `HealthModule`, `PrismaModule`) exposing exact assessment routes under `/api/*` alongside backward-compatible `/api/v1/*` aliases, strict DTO validation (`whitelist: true`, `forbidNonWhitelisted: true`), centralized error envelope (`AllExceptionsFilter`), JSON structured logging (`StructuredLogger` + validated `x-request-id`), `helmet`, CORS, and `@nestjs/throttler`.
- **Database Integrity & Concurrency (`backend/prisma/`)**:
  - Version-controlled SQL migrations using timezone-aware `TIMESTAMPTZ(3)` timestamps, normalized unique `event_code`, and PostgreSQL `CHECK` constraints (`events_event_code_format`, `events_booked_seats_bounds`, `events_total_seats_positive`, `events_price_non_negative`, `events_valid_dates`, `bookings_quantity_positive`, `bookings_prices_non_negative`, `bookings_total_matches_unit_qty`, `bookings_idempotency_pair_check`).
  - Uniform row-level locking (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`) inside `$transaction` for bookings, cancellations, seat additions, updates, and event deletions.
  - Owner-only booking cancellation enforcement (`assertBookingOwner`) rejecting third parties and admins with `403`, while preserving admin inspection (`GET /api/events/:id/bookings`).
  - Database-enforced booking request idempotency (`@@unique([userId, idempotencyKey])` + SHA-256 `requestHash`) plus standard `/api/events/:id/book` `{ tickets }` support.
  - Integer-cent pricing (`priceCents`) in supported currencies (`USD`, `INR`, `EUR`, `GBP`) snapshotted immutably onto `Booking` (`unitPriceCents`, `totalPriceCents`).
- **Frontend (`frontend/`)**: HTML5, CSS3, **Tailwind CSS v4** (`@tailwindcss/vite`), React 19 + Vite + TypeScript SPA featuring upcoming-event discovery & search (`/api/events/search`), `eventCode` badges and form inputs, ticket booking with user-scoped pending recovery, My Bookings two-step cancellation, and an Admin Event Console (create, edit via `PUT`, add seats via `/add-seats`, two-step delete via `DELETE`, cancel event, and inspect bookings).
- **Engineering Docs**:
  - [Assumptions & Scope](docs/requirements/assumptions.md)
  - [Project Specification](docs/requirements/project-spec.md)
  - [Acceptance Criteria](docs/requirements/acceptance-criteria.md)
  - [System Design](docs/architecture/system-design.md) & [Data Model](docs/architecture/data-model.md)
  - [ADRs](docs/architecture/adr/)
  - [Implementation Plan](docs/plans/implementation-plan.md) & [Test Results](docs/testing/test-results.md)
  - [AI Session Transcripts (`prompts/`)](prompts/README.md)

---

## Prerequisites

- **Node.js** `>= 22` (tested on `v24.13.1`)
- **Docker & Docker Compose** (or local PostgreSQL 16)

---

## Environment Variables

### Generating Local Secrets
Generate strong random secrets for local `.env` files (`>= 32` chars for `JWT_SECRET`):
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# or: openssl rand -hex 32
```

### Root Local Docker Compose (`./.env`)
Copy `.env.example` to `.env` before running `docker compose` (binds local dev ports to `127.0.0.1` only; **never** commit `.env` or reuse local dev values in production):

| Variable | Description | Example / Notes |
|---|---|---|
| `POSTGRES_USER` | PostgreSQL user | `postgres` |
| `POSTGRES_PASSWORD` | Local Postgres password | *(generate strong random password)* |
| `POSTGRES_DB` | Postgres database name | `event_booking` |
| `JWT_SECRET` | HS256 signing secret (`>= 32` chars, required) | *(generate random 32+ char hex)* |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Bootstrap admin credentials (required if `NODE_ENV=production`, `>= 12` chars) | *(set in `.env`)* |
| `SEED_USER_EMAIL` / `SEED_USER_PASSWORD` | Bootstrap attendee credentials (required if `NODE_ENV=production`, `>= 12` chars) | *(set in `.env`)* |

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and replace `JWT_SECRET` with a strong secret (`>= 32` characters; placeholder values are rejected at startup):

| Variable | Description | Default / Example |
|---|---|---|
| `PORT` | Backend HTTP port | `3001` |
| `DATABASE_URL` | PostgreSQL connection URI | `postgresql://postgres:<password>@localhost:5433/event_booking?schema=public` |
| `JWT_SECRET` | HS256 signing secret (`>= 32` chars, required) | *(set your own random 32+ char secret)* |
| `JWT_EXPIRES_IN` | JWT expiration duration | `1h` |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated | `http://localhost:5173` |
| `MAX_TICKETS_PER_BOOKING` | Per-booking seat cap (`1..10`) | `10` |
| `THROTTLE_TTL_MS` | Rate-limit window in ms | `60000` |
| `THROTTLE_LIMIT` | Requests per IP per window | `120` |

### Frontend (`frontend/.env`)
Copy `frontend/.env.example` to `frontend/.env`:

| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Backend API base URL | `http://localhost:3001/api` |

---

## Quick Start

### Option A — Local Development Docker Compose (`127.0.0.1` only)
> **Local Development Only**: `docker-compose.yml` binds all ports strictly to `127.0.0.1` and injects all secrets from root `.env` (no hardcoded secrets).

```bash
cp .env.example .env   # fill in generated POSTGRES_PASSWORD, JWT_SECRET, SEED_*_PASSWORD
docker compose up -d --build
docker compose exec backend node dist/prisma/seed.js
```
- Frontend: `http://127.0.0.1:5173` (Nginx proxies `/api/` to `backend:3001`)
- Backend API: `http://127.0.0.1:3001/api` (backward-compatible `/api/v1` aliases active)
- PostgreSQL: `127.0.0.1:5433`

### Option B — Local Development
1. **Start PostgreSQL**:
   ```bash
   docker compose up -d postgres
   ```
2. **Backend Setup, Migrations & Seed**:
   ```bash
   cd backend
   npm install
   npx prisma generate
   npx prisma migrate deploy
   npm run prisma:seed
   npm run start:dev
   ```
3. **Frontend Setup**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Seeded Bootstrap Accounts
`backend/prisma/seed.ts` (`seed-logic.ts`) requires explicit `>= 12`-character, non-demo `SEED_ADMIN_PASSWORD` and `SEED_USER_PASSWORD` (and distinct `SEED_ADMIN_EMAIL` / `SEED_USER_EMAIL`) across every environment (`staging`, `preview`, `production`, unset `NODE_ENV`, and `development`) unless both `NODE_ENV=development` and `ALLOW_DEMO_SEED=true` are explicitly set for local development. Existing accounts holding `SEED_ADMIN_EMAIL` converge to `ADMIN`; an existing `ADMIN` on `SEED_USER_EMAIL` is rejected without silent downgrade.

---

## API Overview (`/api`, with `/api/v1` backward-compatible aliases)

- **Health**: `GET /api/health`
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- **Events**:
  - `GET /api/events` & `GET /api/events/search` (`search` including `eventCode`, `category`, `city`, `status`, `includePast`, `fromDate`, `toDate`, `minPriceCents`, `maxPriceCents`, `currency` when price filtering, `inStockOnly`, `sortBy`, `sortOrder`, `page`, `limit`)
  - `GET /api/events/:id`
  - `POST /api/events` (`ADMIN`, requires unique normalized `eventCode`)
  - `PUT /api/events/:id` & `PATCH /api/events/:id` (`ADMIN`)
  - `DELETE /api/events/:id` (`ADMIN`, `409 Conflict` if event has booking history)
  - `POST /api/events/:id/add-seats` (`ADMIN`, body `{ seats }`; alias `POST /api/events/:id/seats` `{ additionalSeats }`)
  - `GET /api/events/:id/bookings` (`ADMIN`)
- **Bookings**:
  - `POST /api/events/:id/book` (`USER` / `ADMIN`, body `{ tickets }`; optional `Idempotency-Key` supported when supplied)
  - `POST /api/bookings` (`USER` / `ADMIN`, body `{ eventId, quantity }`, mandatory `Idempotency-Key` header `8..128` chars)
  - `GET /api/bookings/me` (`USER` / `ADMIN`)
  - `GET /api/bookings/:id` (Owner or `ADMIN`)
  - `POST /api/bookings/:id/cancel` (**Owner only** — non-owners including `ADMIN` receive `403`)

---

## Running Tests & Quality Checks

### Isolated Test Database Safety
Backend E2E tests **never** run against the development database (`event_booking`). They strictly require the exact database name `event_booking_test`, an allowed host (`localhost`, `127.0.0.1`, `::1`, or `ALLOWED_TEST_DB_HOSTS`), and an allowed PostgreSQL port (`5432`, `5433`, or `ALLOWED_TEST_DB_PORTS`), aborting immediately via `test/test-db-guard.ts` and `scripts/run-e2e.mjs` otherwise.

Create `event_booking_test` once if using the Docker Postgres container:
```bash
docker exec event-booking-postgres psql -U postgres -c "CREATE DATABASE event_booking_test;"
```

### Backend
```bash
cd backend
npm run typecheck
npm run lint
npm run test:unit
npm run test:db-guard
npm run test:e2e   # runs migrations & tests strictly against event_booking_test
npm run build
```

### Frontend
```bash
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
# Repeatable browser E2E (runs isolated against event_booking_test on ports 3002/4173):
npx playwright install chromium
npm run test:e2e
# External Playwright mode requires ALL three flags + explicit host allowlist (even for loopback):
#   ALLOW_EXTERNAL_PLAYWRIGHT=true CONFIRM_DISPOSABLE_E2E_TARGET=true ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS=127.0.0.1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 npm run test:e2e
```

### Submission Package (`release/stagepass-source-release.zip`)
Use **only** `release/stagepass-source-release.zip` for clean source submission (excludes `.env*` except `.env.example`, `node_modules`, `dist`, `coverage`, `*.tsbuildinfo`, logs, Playwright artifacts, and `.git`). Never distribute the full local workspace directory containing `.env`.

### Test Report Summary
Full execution details and environment metadata are recorded in [docs/testing/test-results.md](docs/testing/test-results.md):

- **Backend**: `typecheck` (0 errors), `lint` (0 warnings), `test:unit` (9 suites / 35 tests passed), `test:db-guard` (1 suite / 2 tests passed), `test:e2e` on isolated `event_booking_test` (8 suites / 27 tests passed), `build` passed.
- **Frontend**: `typecheck` (0 errors), `lint` (0 warnings), `npm test` / Vitest (8 files / 44 tests passed), `vite build` (`17.20 kB` CSS / `319.81 kB` JS), isolated Playwright Chromium E2E (`3/3` tests across `1280×800`, `390×844`, `320×568`, 0 console/network errors).
- **Docker Compose & Archive**: `postgres`, `backend`, and `frontend` containers `Up (healthy)` on `127.0.0.1`, HTTP `200` on `/api/health`, `/`, and `/api/events/search?search=SYNTH-2027`; clean archive extraction + `npm ci` + builds/unit tests verified in an isolated temp directory.

---

## Screenshots

Captured from the running application via Playwright (`1280×800`, [screenshots/](screenshots/)):

### 1. Events Dashboard
![Events Dashboard](screenshots/01-events-dashboard.png)

### 2. Event Search & Filtering
![Event Search and Filtering](screenshots/02-events-search-filter.png)

### 3. Event Details & Booking Confirmation
![Event Details and Booking Confirmation](screenshots/03-event-detail-booking.png)

### 4. My Bookings & Cancellation Controls
![My Bookings](screenshots/04-my-bookings.png)

### 5. Admin Event Management Console
![Admin Event Console](screenshots/05-admin-events.png)

### 6. Admin Create, Edit (`eventCode`), and Delete Confirmation Workflow
![Admin Create Edit Delete Workflow](screenshots/06-admin-create-edit-delete.png)

---

## My AI Usage

### AI Tools Used
- **Antigravity** (Google Deepmind IDE Agent): primary coding, architecture, testing, debugging, and verification partner inside the workspace, configured with workspace rules (`AGENTS.md`), hooks (`.agents/hooks.json`), and ported Incubyte Bee skills (`.agents/skills/`).
- **ChatGPT**: independent external reviewer used across iterations to audit generated archives, surface edge-case concurrency/auth defects, and compare the implementation against the original assessment specification.

### How I Used Them
- **Requirement analysis & gap remediation**: Used Antigravity to inspect initial provisional assumptions (`docs/requirements/assumptions.md`) and later map every concrete gap found by comparing against the authoritative Incubyte assessment (`eventCode`, `DELETE /api/events/:id`, owner-only cancellation, `/api/*` endpoints and `{ tickets }`/`{ seats }` payloads, Tailwind CSS, screenshots, and `prompts/` exports).
- **Architecture & database design**: Evaluated PostgreSQL schema constraints, `TIMESTAMPTZ` columns, `SELECT ... FOR UPDATE` row-level locking boundaries, and database-enforced booking idempotency.
- **Implementation & TDD assistance**: Applied vertical-slice **RED → GREEN → REFACTOR** loops across NestJS controllers/services, Prisma SQL migrations, React components, Tailwind CSS v4 styling, and API clients.
- **Debugging & independent code review**: Used ChatGPT audit findings alongside Antigravity's subagent reviewers and real PostgreSQL/Playwright runs to uncover real bugs (such as an exact-capacity concurrent idempotency race, seeded UUID prefix collision during backfilled `event_code` migration, `AuthContext` loading deadlocks on failed login during pending restoration, and sticky navbar overlap in full-page screenshots).
- **Browser & test workflow automation**: Set up isolated Jest E2E (`event_booking_test`), Vitest component tests, Playwright full-stack Chromium QA, and GitHub Actions CI workflows.

### Personal Reflection
Working with AI accelerated scaffolding, systematic test writing, and uncovering subtle concurrency and React race conditions that are easy to overlook manually. At the same time, it highlighted concrete limits of relying on AI without ground-truth checks: earlier iterations operated under provisional requirements (`AGENTS.md` / `assumptions.md`), introduced `/api/v1` instead of `/api`, allowed admin booking cancellation instead of strict owner-only cancellation, styled exclusively with custom CSS tokens instead of Tailwind CSS, and lacked an `eventCode` column until the authoritative specification was cross-checked. Treating AI output as untrusted draft work until verified—running every migration against a populated PostgreSQL database, observing actual `23505` or E2E failures, reading Playwright screenshots directly, and keeping human ownership over acceptance criteria, secrets hygiene, and submission truth—proved essential for responsible AI-assisted engineering. See [prompts/README.md](prompts/README.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for exported Antigravity transcripts, honest ChatGPT export status, and third-party Bee attribution.
