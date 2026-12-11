# Requirements Assumptions & Gaps

> **Scope History & Reconciliation Notice**: Earlier development iterations operated without the original assignment file under provisional scope recorded below. Once the authoritative Incubyte Event Ticket Booking System assessment specification was supplied, missing requirements (`eventCode`, `DELETE /api/events/:id`, owner-only cancellation, exact `/api/*` endpoints and `{ tickets }`/`{ seats }` contracts, Tailwind CSS v4, screenshots, and `prompts/` exports) were implemented and reconciled.

---

## 1. Confirmed Provisional Scope (From Conversation)

The following capabilities were explicitly confirmed in our mission brief:

1. User registration and login.
2. Authentication and role-based authorization (`USER` and `ADMIN`).
3. Admin-managed events (create, update, manage lifecycle/status).
4. Event listing and searching.
5. Event filtering and pagination.
6. Booking tickets.
7. Ticket availability and capacity management.
8. Booking cancellation.
9. Admin ability to add seats.
10. Correct price snapshots on bookings.
11. Secure ownership checks on bookings.
12. Concurrency-safe booking (no overselling under concurrent requests).

---

## 2. Inferred Behavior & Conservative Engineering Decisions

| # | Area | Inferred Decision | Rationale & Impact |
|---|------|-------------------|--------------------|
| A1 | **Seat & Capacity Model** | Capacity-pool model (`totalSeats`, `bookedSeats`, derived `availableSeats = totalSeats - bookedSeats`) per event rather than numbered seat maps (`A1`, `B2`). | Matches "ticket availability and capacity management", "booking tickets" (by quantity), and "admin ability to add seats" without inventing unrequested seat-map layout UIs. Reversing to numbered seats later would require a `Seat` table migration. |
| A2 | **Monetary Representation & Currencies** | Store `priceCents` (event) and `unitPriceCents` / `totalPriceCents` (booking) as non-negative PostgreSQL integers (`INTEGER`), plus `currency` restricted to supported ISO-4217 codes (`USD`, `INR`, `EUR`, `GBP`; default `'USD'`). | Eliminates IEEE-754 floating-point rounding drift and prevents unsupported/arbitrary currency strings. |
| A3 | **Price Snapshot Immutability** | When a booking is created, `unitPriceCents` is copied from `event.priceCents` and `totalPriceCents = unitPriceCents * quantity`. Subsequent `PUT / PATCH /api/events/:id` price updates do not modify existing bookings. | Directly fulfills "correct price snapshots" and protects historical auditability. |
| A4 | **Event Lifecycle & Rescheduling Policy** | `DRAFT`, `PUBLISHED`, `CANCELLED`. Allowed transitions: `DRAFT -> PUBLISHED`, `DRAFT -> CANCELLED`, `PUBLISHED -> CANCELLED`. Reverse transitions (`CANCELLED -> *`, `PUBLISHED -> DRAFT`) are rejected (`409 Conflict`). Once `bookedSeats > 0`, schedule edits (`startsAt`/`endsAt`) are rejected (`409 Conflict`), and moving `startsAt` into the past is always rejected. Cancelled events cannot be modified. Public `GET /events` returns upcoming (`startsAt > now`) `PUBLISHED` events by default (`includePast=true` and non-`PUBLISHED` filters are restricted to `ADMIN`, `403 Forbidden` otherwise). `GET /events/:id` hides `DRAFT` from non-admins (`404 Not Found`) while allowing `PUBLISHED` and `CANCELLED` reads. Bookings are allowed only on `PUBLISHED` future events. | Prevents inconsistent booking states from post-booking rescheduling, hides past events from public Upcoming listings, and preserves cancelled event visibility for existing attendees. |
| A5 | **Cancellation & Ownership Policy** | Users can cancel their own `CONFIRMED` booking if the event has not started (`event.startsAt > now`). Cancelling transitions status to `CANCELLED` (`cancelledAt` timestamp) and atomically decrements `event.bookedSeats`. Repeated cancel calls return `409 Conflict` without double-restoring seats. When an Admin cancels an event (`PUBLISHED -> CANCELLED`), all `CONFIRMED` bookings on that event are atomically marked `CANCELLED` and `bookedSeats` is reset to `0`. Ownership rule: viewing (`GET /api/bookings/:id` and `GET /api/events/:id/bookings`) permits owner or `ADMIN`; cancellation (`POST /api/bookings/:id/cancel` and `/api/v1/...`) is strictly **owner-only** (`403 Forbidden` for any other user including `ADMIN`). | Enforces the assessment rule that only the user who made a booking can cancel it while preserving admin event-booking inspection. |
| A6 | **Admin Add Seats & Event Deletion** | Supports exact assessment route `POST /api/events/:id/add-seats` `{ seats: number }` (`>= 1` integer) plus backward-compatible `/api/v1/events/:id/seats` `{ additionalSeats }`. `DELETE /api/events/:id` locks the event `FOR UPDATE` and rejects deletion with `409 Conflict` (`EVENT_HAS_BOOKINGS`) if any bookings exist (preserving history). | Satisfies admin capacity management and safe deletion without orphaned or lost booking history. |
| A10 | **Event Code & API Prefix Compatibility** | Every event requires a unique normalized (`trim + UPPERCASE`) `eventCode` (`events_event_code_key`, `events_event_code_format`). Backend serves `/api/*` (assessment specification) alongside `/api/v1/*` aliases without duplicating service logic. | Ensures strict assessment compatibility while keeping earlier client routes functional. |
| A7 | **Max Tickets Per Booking & Currency** | Per-booking quantity is capped at `1 <= quantity <= MAX_TICKETS_PER_BOOKING` (`MAX_TICKETS_PER_BOOKING` validated integer `1..10`, default `10`). Event `currency` must be one of `USD | INR | EUR | GBP` and cannot be changed once `bookedSeats > 0`. | Prevents single-request venue exhaustion and mixed-currency booking snapshots on the same event. |
| A8 | **Authentication, JWT Strength & Revocation Limitation** | Stateless HS256 JWT Bearer access tokens (`1h`), Argon2id password hashing, `JWT_SECRET` enforced `>= 32` characters (placeholder rejected at startup). Public `/auth/register` always assigns `USER` role. Admin accounts are seeded or promoted out-of-band. **Limitation**: Because tokens are stateless without a server-side denylist or refresh-token rotation, a compromised JWT or demoted/deleted user's token remains valid until `exp` (except deleted users fail `JwtStrategy.validate` DB lookup). | Prevents weak secrets and signup privilege escalation while documenting stateless JWT trade-offs transparently. |
| A9 | **Technology Stack** | NestJS + TypeScript (strict), PostgreSQL 16, Prisma ORM + SQL migrations, React + Vite + TypeScript frontend, Docker Compose. | Aligned with preferred baseline and verified available (`Node 24`, `Docker 29.9`, `Docker Compose v5.6`, `PostgreSQL 16`). |

---

## 3. Reconciled Assessment Scope & Documented Boundaries

Once the authoritative Incubyte Event Ticket Booking System specification was provided, all prior ambiguity gaps were resolved:

1. **API & Data Model Alignment (Resolved)**: Normalized unique `eventCode`, exact `/api/*` primary endpoints alongside `/api/v1/*` compatibility aliases, `PUT /api/events/:id`, history-safe `DELETE /api/events/:id`, `{ tickets }` booking payload, `{ seats }` add-seats payload, and owner-only booking cancellation (`403` for `ADMIN` cancelling another user's booking) are all implemented and verified.
2. **Frontend Stack & Discovery Controls (Resolved)**: React + Vite + TypeScript + Tailwind CSS v4, date/price/currency search filters (`EventsPage`), explicit disabled Book button when unbookable (`EventDetailPage`), and six verified Playwright screenshots embedded in `README.md`.
3. **Seat Tier / Ticket Category Variants (Non-requested Boundary)**: Single ticket price and capacity pool per event (`totalSeats` / `bookedSeats` / `availableSeats`) rather than numbered VIP/General seat-map tiers.
4. **Payment Provider Integration (Non-requested Boundary)**: Instant confirmation (`CONFIRMED`) upon atomic seat reservation; real payment checkout (Stripe/Razorpay webhooks) is excluded, so the UI avoids claiming "Paid".
5. **Email / Notification Delivery (Non-requested Boundary)**: No SMTP email dispatch is configured or required.
6. **Submission Artifacts (Explicitly Tracked)**: Antigravity prompt exports, clean source release ZIP, README, and screenshots are tracked in the workspace; complete ChatGPT web export and final local Git commit + `stagepass.bundle` creation remain explicitly noted where manual host/user action is required.
