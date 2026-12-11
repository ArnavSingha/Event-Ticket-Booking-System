# Acceptance Criteria

Every criterion describes one observable behavior and maps to automated tests. Checkboxes are ticked `[x]` only after real test execution passes.

---

## Slice 1: Authentication, RBAC & Health Foundation
- [x] `GET /api/health` (and `/api/v1/health`) returns `200` when PostgreSQL is reachable.
- [x] User can register with valid `name`, `email`, and `password` (>= 8 chars) and receives `201` with `accessToken` and `role: "USER"` (no `passwordHash` in body).
- [x] Registration normalizes email case and rejects duplicate emails with `409 Conflict` (including concurrent duplicate registration races).
- [x] Registration rejects unknown/role fields (`role: "ADMIN"`) and whitespace-only names with `400 Bad Request` (`forbidNonWhitelisted`).
- [x] User can log in with valid credentials and receives `200` with `accessToken`.
- [x] Login rejects wrong password or unknown email with identical `401 Unauthorized` message without leaking which field failed.
- [x] `GET /api/auth/me` (and `/api/v1/auth/me`) returns current user profile with valid JWT and `401` when token is missing or invalid.
- [x] Protected admin endpoints reject `USER` role tokens with `403 Forbidden`.
- [x] Seed script (`prisma/seed.ts`) creates idempotent baseline `ADMIN`, demo `USER`, and sample `PUBLISHED` events in non-production environments when explicitly permitted (verified live via `npm run prisma:seed` + `GET /api/events`).

## Slice 2: Admin Event Management & Seat Addition
- [x] Admin can create an event with unique normalized `eventCode`, title, description, venue, city, category, `startsAt`, `endsAt`, `priceCents`, `currency` (`USD | INR | EUR | GBP`), and `totalSeats`.
- [x] Event creation rejects `endsAt <= startsAt`, negative `priceCents`, invalid `currency`, or `totalSeats < 1` with `400 Bad Request`, and rejects duplicate `eventCode` (including concurrent creates) with `409 Conflict`.
- [x] Admin can update event details (`PUT /api/events/:id` and `PATCH`), ticket price, and valid forward status (`DRAFT -> PUBLISHED`, `DRAFT -> CANCELLED`, `PUBLISHED -> CANCELLED`), while rejecting updates to `CANCELLED` events.
- [x] Admin cannot perform invalid reverse status transitions (`CANCELLED -> PUBLISHED`, `PUBLISHED -> DRAFT`) and receives `409 Conflict`.
- [x] Admin cannot set `totalSeats` below existing `bookedSeats` via update (`409 Conflict`).
- [x] Cancelling an event (`PUBLISHED -> CANCELLED`) atomically marks existing `CONFIRMED` bookings `CANCELLED` and sets `bookedSeats = 0`.
- [x] Admin can add seats via `POST /api/events/:id/add-seats` (`{ seats }`) and `/api/v1/events/:id/seats` (`{ additionalSeats }`), atomically increasing `totalSeats` and `availableSeats`.
- [x] Adding non-positive seats (`<= 0`) fails with `400 Bad Request`, and adding seats to a `CANCELLED` event fails with `409 Conflict`.
- [x] Admin can view paginated bookings for an event via `GET /api/events/:id/bookings` (`403 Forbidden` for `USER`).

## Slice 3: Event Listing, Search, Filtering & Pagination
- [x] Public `GET /api/events` (and `/api/events/search`) returns only upcoming `PUBLISHED` events by default with `{ items, meta: { page, limit, total, totalPages } }`.
- [x] Non-admin caller explicitly requesting `?status=DRAFT` or `?status=CANCELLED` receives `403 Forbidden` (Admin receives matching events).
- [x] Search query filters case-insensitively across `title`, `eventCode`, `description`, `venue`, and `city`.
- [x] Filters work individually and in combination for `category`, `city`, `fromDate`, `toDate`, `minPriceCents`, `maxPriceCents` (paired with `currency`), `inStockOnly`, and `sortBy`/`sortOrder`.
- [x] Pagination returns deterministic, non-overlapping slices and accurate `total` / `totalPages`.
- [x] `GET /api/events/:id` returns `eventCode` and `availableSeats` for `PUBLISHED`/`CANCELLED` events and hides `DRAFT` events from non-admins (`404 Not Found`).

## Slice 4: Concurrency-Safe Booking & Price Snapshots
- [x] Authenticated user can book `1..MAX_TICKETS_PER_BOOKING` tickets via `POST /api/events/:id/book` (`{ tickets }`) or `/api/v1/bookings` (`{ eventId, quantity }`) with a mandatory `Idempotency-Key` for a `PUBLISHED` future event and receives `201` with `bookingCode`, `status: "CONFIRMED"`, `unitPriceCents`, and `totalPriceCents`.
- [x] Booking rejects `quantity < 1` or `quantity > MAX_TICKETS_PER_BOOKING` with `400 Bad Request`.
- [x] Booking decrements `availableSeats` (increments `bookedSeats`) atomically in PostgreSQL.
- [x] Booking rejects requests where `quantity > availableSeats` with `409 Conflict`.
- [x] Booking rejects requests for `DRAFT`, `CANCELLED`, or already-started events with `409 Conflict`.
- [x] When Admin updates `event.priceCents` after a booking is created, existing bookings retain their original `unitPriceCents` and `totalPriceCents`.
- [x] Under concurrent parallel booking requests (`Promise.all` against real PostgreSQL) competing for limited remaining seats, total confirmed booked seats never exceed `totalSeats` and losing requests receive `409 Conflict`.

## Slice 5: Booking History, Ownership Checks & Safe Cancellation
- [x] `GET /api/bookings/me` (and `/api/v1/bookings/me`) returns only the authenticated user's bookings, paginated and sorted newest-first.
- [x] `GET /api/bookings/:id` returns `200` to the booking owner and `ADMIN`, and `403 Forbidden` to another non-admin user.
- [x] `POST /api/bookings/:id/cancel` (and `/api/v1/bookings/:id/cancel`) marks a `CONFIRMED` booking `CANCELLED`, sets `cancelledAt`, and restores `bookedSeats` atomically (**owner-only**; `ADMIN` and third parties receive `403 Forbidden`).
- [x] Another non-admin user attempting to cancel someone else's booking receives `403 Forbidden` and seats are unchanged.
- [x] Attempting to cancel an already-cancelled booking returns `409 Conflict` and does not double-restore seats.
- [x] Attempting to cancel a booking after `event.startsAt` has passed is rejected with `409 Conflict`.

## Slice 6: Frontend User & Admin Flows
- [x] Event catalog search, rendering, and empty-state reset verified in Vitest (`EventsPage.test.tsx`) and live Vite serving (`200 OK`).
- [x] Login and registration form submission + error rendering verified in Vitest (`AuthPages.test.tsx`). *(Full page-reload session persistence in live Chrome pending remote debugging.)*
- [x] Event detail live total calculation, booking submission, and remaining-seat quantity clamping verified in Vitest (`EventDetailPage.test.tsx`).
- [x] My Bookings price snapshot rendering and two-step cancellation flow verified in Vitest (`MyBookingsPage.test.tsx`).
- [x] Admin Console seat-input validation, seat addition, and cancellation confirmation guard verified in Vitest (`AdminEventsPage.test.tsx`).
- [x] Live Chromium browser QA across desktop (`1280×800`), mobile (`390×844`), and narrow mobile (`320×568`) viewports verified via automated Playwright suite (`frontend/e2e/stagepass.spec.ts`, `0` console/page/network errors, `0` horizontal overflow). *(Chrome DevTools MCP remains blocked by absent `DevToolsActivePort` on host.)*

## Slice 7: Authoritative Assessment Compliance Contracts
- [x] Every event enforces a trimmed, uppercase unique `eventCode` at DB, DTO, and UI levels, handling sequential and concurrent duplicates with `409 Conflict`.
- [x] `GET /api/events/search` routes ahead of `GET /api/events/:id` and matches `eventCode` alongside text/category/date/price filters.
- [x] `PUT /api/events/:id` updates events alongside `PATCH`, and `DELETE /api/events/:id` deletes zero-booking events cleanly (`200`) while blocking events with confirmed or cancelled booking history (`409 EVENT_HAS_BOOKINGS`).
- [x] `POST /api/events/:id/book` `{ tickets }` and `POST /api/events/:id/add-seats` `{ seats }` operate cleanly via service-layer delegation without duplicated business logic.
- [x] Frontend integrates Tailwind CSS v4 (`@tailwindcss/vite`) utility classes across layout, event cards, detail booking view, My Bookings, Auth pages, and Admin Event Console.
