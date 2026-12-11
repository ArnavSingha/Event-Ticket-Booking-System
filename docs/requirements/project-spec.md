# Project Specification — Event Ticket Booking System

> **Risk Classification (Incubyte Bee Triage)**: **HIGH** (Touches authentication, RBAC authorization, IDOR ownership boundaries, financial price snapshots, database migrations, and concurrent inventory mutations).
> **Process Tier**: `full` (Spec + Acceptance Criteria + Architecture + Prescriptive Plan + Hard Floors + Independent Review + Real-DB Concurrency & Browser Verification).

---

## 1. Domain Entities & State Transitions

### 1.1 `User`
- `id`: UUID (PK)
- `email`: string (unique, normalized lowercase)
- `name`: string (2..100 chars)
- `passwordHash`: string (Argon2id, never exposed in API responses)
- `role`: enum `USER | ADMIN` (defaults to `USER` on public registration)
- `createdAt`, `updatedAt`: timestamps

### 1.2 `Event`
- `id`: UUID (PK)
- `eventCode`: string (unique, trimmed uppercase, 3..32 chars matching normalized code rules; column `event_code` with `events_event_code_key` & `events_event_code_format`)
- `title`: string (3..150 chars)
- `description`: string (10..4000 chars)
- `venue`: string (2..200 chars)
- `city`: string (2..100 chars)
- `category`: enum `CONCERT | CONFERENCE | WORKSHOP | SPORTS | THEATER | OTHER`
- `startsAt`: DateTime (UTC)
- `endsAt`: DateTime (UTC, `endsAt > startsAt`)
- `priceCents`: integer (`>= 0`)
- `currency`: string (3-letter ISO code: `USD | INR | EUR | GBP`, default `'USD'`)
- `totalSeats`: integer (`>= 1`)
- `bookedSeats`: integer (`0 <= bookedSeats <= totalSeats`)
- `status`: enum `DRAFT | PUBLISHED | CANCELLED`
- `createdById`: UUID (FK -> `User.id`)
- `createdAt`, `updatedAt`: timestamps

**Derived field**: `availableSeats = totalSeats - bookedSeats`.

### 1.3 `Booking`
- `id`: UUID (PK)
- `bookingCode`: string (unique human-readable reference, e.g. `EVT-XXXXXX`)
- `userId`: UUID (FK -> `User.id`)
- `eventId`: UUID (FK -> `Event.id`)
- `quantity`: integer (`1 <= quantity <= 10`)
- `unitPriceCents`: integer (`>= 0`, snapshotted from `Event.priceCents` at booking time)
- `totalPriceCents`: integer (`= unitPriceCents * quantity`, snapshotted)
- `currency`: string (snapshotted from `Event.currency`)
- `idempotencyKey`: optional unique-per-user request key (`@@unique([userId, idempotencyKey])`) + `requestHash` (SHA-256 of `{ eventId, quantity }`)
- `status`: enum `CONFIRMED | CANCELLED`
- `cancelledAt`: DateTime? (`TIMESTAMPTZ(3)`)
- `createdAt`, `updatedAt`: timestamps (`TIMESTAMPTZ(3)`)

**State Transitions**:
- `Booking`: Created as `CONFIRMED` -> transitions once to `CANCELLED` (terminal).
- `Event`: `DRAFT -> PUBLISHED`, `DRAFT -> CANCELLED`, `PUBLISHED -> CANCELLED`. Reverse transitions (`CANCELLED -> *`, `PUBLISHED -> DRAFT`) are rejected (`409 Conflict`). Cancelling an event atomically transitions its `CONFIRMED` bookings to `CANCELLED` and sets `bookedSeats = 0`.

---

## 2. Business Invariants

1. **No Overselling**: At all times in PostgreSQL, `0 <= bookedSeats <= totalSeats`.
2. **Concurrent Safety**: Concurrent mutations to an event (`createBooking`, `cancelBooking`, `addSeats`, `updateEvent`) acquire a row-level lock via `SELECT ... FROM events WHERE id = $1 FOR UPDATE` inside a PostgreSQL transaction in a uniform lock order (`Event` first, then `Booking`), ensuring exact remaining seat checks and zero lost updates or deadlocks.
3. **Price Snapshot Immutability**: `Booking.unitPriceCents` and `Booking.totalPriceCents` are computed once at creation and never altered by later `Event.priceCents` updates.
4. **Atomic Cancellation & Seat Restoration**: Cancelling a `CONFIRMED` booking atomically locks the `Event` row, locks/guards the `Booking` row (`status = CONFIRMED`), sets `status = CANCELLED` and `cancelledAt = now()`, and decrements `Event.bookedSeats` by `booking.quantity`. Double cancellation is rejected with `409 Conflict`.
5. **Safe Seat Addition & Event Deletion**: Admin `addSeats(eventId, seats)` requires `seats >= 1` and atomically increments `totalSeats` inside a locked transaction (preserving maximum capacity limits). Updating `totalSeats` via `PUT /api/events/:id` or `PATCH /api/events/:id` rejects values `< bookedSeats` and edits to `CANCELLED` events. `DELETE /api/events/:id` locks the event and deletes zero-booking events cleanly while rejecting events that already have booking history (`409 Conflict`, preserving historical records).
6. **Strict Ownership & RBAC**:
   - Public registration cannot create `ADMIN` users.
   - Only `ADMIN` can create, update, publish, cancel, delete events, or add seats.
   - Only the user who created a booking can cancel it (`booking.userId === currentUser.id`; `403 Forbidden` otherwise, including `ADMIN` attempting to cancel another user's individual booking). Booking read access (`GET /api/bookings/:id` and `GET /api/events/:id/bookings`) allows the owner or `ADMIN`.

---

## 3. API Contract (`/api` primary; `/api/v1` backward-compatible aliases)

### Auth
- `POST /api/auth/register` -> `201 Created` `{ user: { id, email, name, role }, accessToken }`
- `POST /api/auth/login` -> `200 OK` `{ user: { id, email, name, role }, accessToken }`
- `GET /api/auth/me` (Auth) -> `200 OK` `{ id, email, name, role, createdAt }`

### Events
- `GET /api/events` & `GET /api/events/search` (Public, optional Auth) -> Query: `search` (matches `title`, `eventCode`, `description`, `venue`, `city`), `category`, `city`, `status` (non-admins omitting `status` default to `PUBLISHED`; non-admins explicitly passing `DRAFT` or `CANCELLED` receive `403 Forbidden`), `includePast` (`ADMIN` only; defaults to `false` so public listing shows upcoming events `startsAt > now`), `fromDate`, `toDate` (supports timezone-aware ISO timestamps and inclusive calendar-day `YYYY-MM-DD`), `minPriceCents`, `maxPriceCents`, `currency` (required when `minPriceCents` or `maxPriceCents` is supplied), `inStockOnly` (`true`/`false`), `sortBy` (`startsAt` | `priceCents` | `createdAt`), `sortOrder` (`asc` | `desc`), `page` (default 1, max 10,000), `limit` (default 12, max 50). Returns `{ items, meta: { page, limit, total, totalPages } }`.
- `GET /api/events/:id` (Public for `PUBLISHED`/`CANCELLED`; `ADMIN` for `DRAFT`) -> `200 OK` Event detail with `eventCode` and `availableSeats` (`404` if `DRAFT` and caller is not `ADMIN`).
- `POST /api/events` (`ADMIN`) -> `201 Created` (requires unique normalized `eventCode`)
- `PUT /api/events/:id` & `PATCH /api/events/:id` (`ADMIN`) -> `200 OK`
- `DELETE /api/events/:id` (`ADMIN`) -> `200 OK` (or `409 Conflict` if bookings exist)
- `POST /api/events/:id/add-seats` (`ADMIN`) -> Body: `{ seats: number }` (plus alias `POST /api/v1/events/:id/seats` `{ additionalSeats }`) -> `200 OK` updated event.
- `GET /api/events/:id/bookings` (`ADMIN`) -> Paginated bookings for that event.

### Bookings
- `POST /api/events/:id/book` (`USER` or `ADMIN`) -> Headers: required `Idempotency-Key` (8..128 chars; `400 Bad Request` if missing/invalid) -> Body: `{ tickets: 1..10 }` (plus alias `POST /api/v1/bookings` `{ eventId, quantity }`) -> `201 Created` Booking with price snapshot (replays original booking on identical retry; `409 Conflict` if key reused with different payload).
- `GET /api/bookings/me` (`USER` or `ADMIN`) -> Query: `status`, `page`, `limit` -> Current user's bookings with event summary (`eventCode` included).
- `GET /api/bookings/:id` (Auth, Owner or `ADMIN`) -> `200 OK` Booking detail.
- `POST /api/bookings/:id/cancel` (Auth, Owner only) -> `200 OK` Cancelled booking (`403 Forbidden` for non-owners including `ADMIN`).

### Health
- `GET /api/health` -> `200 OK` `{ status: "ok", database: "up" }`

---

## 4. Vertical Slices

- **Slice 1 (Walking Skeleton + Auth & RBAC)**: Project setup, PostgreSQL/Prisma schema + initial migration with DB `CHECK` constraints, `/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, JWT + Role guard, strict DTO validation, rate limiting, security headers.
- **Slice 2 (Admin Event Management, Deletion & Adding Seats)**: Create/update/delete events with unique `eventCode`, reject `totalSeats < bookedSeats`, `POST /api/events/:id/add-seats` atomic seat addition, Admin RBAC protection.
- **Slice 3 (Public Event Listing, Search, Filtering & Pagination)**: `GET /api/events` & `/api/events/search` with search (`title`/`eventCode`/`description`/`venue`/`city`), filters (`category`, `city`, `date range`, `price range` + `currency`, `inStockOnly`), deterministic sorting & pagination, `GET /api/events/:id` visibility rules.
- **Slice 4 (Concurrency-Safe Ticket Booking & Price Snapshots)**: `POST /api/events/:id/book` with `SELECT ... FOR UPDATE`, availability verification, mandatory `Idempotency-Key`, `unitPriceCents`/`totalPriceCents` snapshot, price-change isolation verification, concurrent oversell integration test.
- **Slice 5 (Booking History, Ownership Checks & Safe Cancellation)**: `GET /api/bookings/me`, `GET /api/bookings/:id` ownership/IDOR protection, owner-only `POST /api/bookings/:id/cancel` atomic seat restoration + double-cancel prevention + started-event guard.
- **Slice 6 (Frontend Application — Auth, Catalog, Booking & Admin Console)**: React + Vite + TypeScript + Tailwind CSS v4 UI with deliberate design system, login/register, searchable/filterable/paginated event catalog (including date range, price range, and currency filters), event detail & ticket booking (explicit disabled Book button when unbookable), My Bookings with cancellation, Admin dashboard (create/edit/publish/delete/cancel events & add seats).
- **Slice 7 (End-to-End Verification, Security Audit & Browser QA)**: Real DB concurrency tests, assessment compliance endpoints, multi-agent independent review, and live Chromium Playwright QA across desktop (`1280×800`) and mobile (`390×844`, `320×568`) viewports.

---

## 5. Out of Scope (Explicitly Excluded Per Provisional Scope)
- Real payment gateway (Stripe/Razorpay) processing and webhooks.
- Individual numbered seat-map selection UI.
- Email/SMS notifications and PDF ticket attachments.
- Refresh token rotation / OAuth2 social login.
