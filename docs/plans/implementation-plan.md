# Implementation Plan — Event Ticket Booking System

> Authored following Incubyte Bee `/bee:planner` methodology (`docs/plans/`).
> **Risk**: HIGH · **Process Tier**: `full` · **Hard Floors**: Slices 1, 2, 4, 5 touch high-risk surfaces (auth, RBAC, migrations, concurrency, pricing snapshots, ownership) and require mandatory security + coupling + real-DB verification.

## Plan-Global Header

- **Architectural Style**: Modular Layered Monolith (`Controllers -> Services -> Pure Domain Rules -> Prisma/PostgreSQL`). Dependencies point inward.
- **Shared Lexicon**: `User`, `Role` (`USER | ADMIN`), `Event`, `EventStatus` (`DRAFT | PUBLISHED | CANCELLED`), `EventCategory`, `Booking`, `BookingStatus` (`CONFIRMED | CANCELLED`), `totalSeats`, `bookedSeats`, `availableSeats`, `priceCents`, `unitPriceCents`, `totalPriceCents`, `currency`, `bookingCode`.
- **Uniform Lock Ordering Invariant**: All event/booking write transactions acquire `SELECT ... FROM events WHERE id = $1 FOR UPDATE` **first**, before mutating `events` or `bookings`, preventing deadlocks and stale-read `CHECK` failures.
- **Capability Tier**: All slices executed with strict TDD (`RED -> GREEN -> REFACTOR`) and verified against real PostgreSQL 16.

---

## Slice 1: Walking Skeleton — Auth, RBAC & Health (FLOORED: auth, security, migrations)
- **Design Intent**: Establish strict config/validation, DB connectivity probe, Argon2id auth, JWT issuance, and RBAC guards.
- **Structure (Signatures)**:
  - `PrismaService`: `onModuleInit(): Promise<void>`, `onModuleDestroy(): Promise<void>`
  - `HealthController`: `check(): Promise<{ status: string; database: string }>`
  - `AuthService`: `register(dto: RegisterDto): Promise<AuthResponse>`, `login(dto: LoginDto): Promise<AuthResponse>`, `getProfile(userId: string): Promise<UserProfile>`
  - `AuthController`: `register(dto: RegisterDto)`, `login(dto: LoginDto)`, `me(user: AuthenticatedUser)`
  - `RolesGuard`: `canActivate(context: ExecutionContext): boolean`
- **Collaborators**: `AuthController -> AuthService -> PrismaService` + `argon2` + `JwtService`.
- **Control Flow & Errors**: Normalize email (`trim().toLowerCase()`) -> lookup existing (`409 Conflict` on duplicate) -> `argon2.hash` -> create `Role.USER` -> sign JWT -> return sanitized `UserProfile`. Login verifies hash (`401 Unauthorized` generic message on miss/mismatch). Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- **Test Strategy**: Unit tests (`auth.service.spec.ts`, `roles.guard.spec.ts`); real-DB integration tests (`test/auth.e2e-spec.ts`) covering health, register, duplicate `409`, role-injection `400`, login `401`, `/auth/me`, and RBAC `403`.

## Slice 2: Admin Event Management & Atomic Seat Addition (FLOORED: authorization, migrations)
- **Design Intent**: Admin CRUD with transactional locking on capacity/status edits and atomic seat increments.
- **Structure (Signatures)**:
  - `event-rules.ts` (pure): `validateEventDates(startsAt: Date, endsAt: Date): void`, `assertEventTransition(from: EventStatus, to: EventStatus): void`, `calculateAvailableSeats(totalSeats: number, bookedSeats: number): number`
  - `EventsService`: `createEvent(adminId: string, dto: CreateEventDto): Promise<EventDto>`, `updateEvent(id: string, dto: UpdateEventDto): Promise<EventDto>`, `addSeats(id: string, dto: AddSeatsDto): Promise<EventDto>`, `getEventBookings(eventId: string, query: PaginationQueryDto): Promise<PaginatedBookingsDto>`
  - `EventsController`: `create(...)`, `update(...)`, `addSeats(...)`, `getEventBookings(...)`
- **Collaborators**: `EventsController -> EventsService -> event-rules.ts + PrismaService`.
- **Control Flow & Errors**: `updateEvent` & `addSeats` run inside `$transaction` with `SELECT ... FROM events WHERE id = $1 FOR UPDATE`. Invalid date range / non-positive seats -> `400 Bad Request`; `totalSeats < bookedSeats`, invalid status transition, currency change when `bookedSeats > 0`, or `addSeats` on `CANCELLED` event -> `409 Conflict`. Transitioning to `CANCELLED` atomically updates `CONFIRMED` bookings to `CANCELLED` and sets `bookedSeats = 0`.
- **Test Strategy**: Unit tests (`event-rules.spec.ts`); real-DB integration tests (`test/events-admin.e2e-spec.ts`).

## Slice 3: Event Listing, Search, Filtering & Pagination
- **Design Intent**: Public catalog query with strict draft visibility and DB-level column filtering.
- **Structure (Signatures)**:
  - `EventsService`: `listEvents(query: QueryEventsDto, caller?: AuthenticatedUser): Promise<PaginatedEventsDto>`, `getEventById(id: string, caller?: AuthenticatedUser): Promise<EventDto>`
  - `EventsController`: `list(query: QueryEventsDto, user?: AuthenticatedUser)`, `findOne(id: string, user?: AuthenticatedUser)` (uses `OptionalJwtAuthGuard`)
- **Control Flow & Errors**: Non-admin passing explicit `status=DRAFT|CANCELLED` -> `403 Forbidden`; omitted `status` defaults to `PUBLISHED`. `inStockOnly` compares `bookedSeats < prisma.event.fields.totalSeats` in PostgreSQL. `getEventById` returns `404` for `DRAFT` when caller is not `ADMIN`.
- **Test Strategy**: Real-DB integration tests (`test/events-query.e2e-spec.ts`).

## Slice 4: Concurrency-Safe Booking & Price Snapshots (FLOORED: concurrency, pricing)
- **Design Intent**: Serialize concurrent ticket reservations per event row and freeze pricing snapshots at purchase time.
- **Structure (Signatures)**:
  - `booking-rules.ts` (pure): `computePriceSnapshot(unitPriceCents: number, quantity: number): { unitPriceCents: number; totalPriceCents: number }`, `generateBookingCode(): string`, `assertBookableEvent(event: LockableEventSnapshot, quantity: number, now: Date): void`
  - `BookingsService`: `createBooking(userId: string, dto: CreateBookingDto): Promise<BookingDto>`
  - `BookingsController`: `create(user: AuthenticatedUser, dto: CreateBookingDto)`
- **Control Flow & Errors**: Validate `1 <= quantity <= maxTicketsPerBooking` (`400`). Inside `$transaction`: `SELECT ... FROM events WHERE id = $1 FOR UPDATE` -> `404` if missing -> `assertBookableEvent` (`409` if not `PUBLISHED`, `startsAt <= now`, or `bookedSeats + quantity > totalSeats`) -> increment `bookedSeats` -> generate CSPRNG `EVT-XXXXXXXX` bookingCode (retrying `P2002` up to 3x) -> insert `Booking` with snapshot.
- **Test Strategy**: Unit tests (`booking-rules.spec.ts`); real-DB integration + parallel `Promise.all` concurrency tests + price mutation isolation tests (`test/bookings-concurrency.e2e-spec.ts`).

## Slice 5: Booking History, Ownership Checks & Safe Cancellation (FLOORED: authorization, concurrency)
- **Design Intent**: Owner-scoped booking history/detail and idempotent, concurrency-safe cancellation.
- **Structure (Signatures)**:
  - `booking-rules.ts` (pure): `assertBookingAccess(bookingUserId: string, caller: { id: string; role: Role }): void`, `assertCancellable(bookingStatus: BookingStatus, eventStartsAt: Date, now: Date): void`
  - `BookingsService`: `getMyBookings(userId: string, query: QueryBookingsDto): Promise<PaginatedBookingsDto>`, `getBookingById(id: string, caller: AuthenticatedUser): Promise<BookingDto>`, `cancelBooking(id: string, caller: AuthenticatedUser): Promise<BookingDto>`
  - `BookingsController`: `myBookings(...)`, `findOne(...)`, `cancel(...)`
- **Control Flow & Errors**: `cancelBooking` runs inside `$transaction`: lookup booking -> `404` if missing -> `assertBookingAccess` (`403` if non-owner & non-admin) -> lock `Event` row (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`) -> lock/re-read `Booking` (`SELECT ... FROM bookings WHERE id = $1 FOR UPDATE`) -> `assertCancellable` (`409` if already `CANCELLED` or `event.startsAt <= now`) -> mark `CANCELLED` + decrement `event.bookedSeats`.
- **Test Strategy**: Real-DB IDOR, double-cancel, concurrency cancel+book, and past-event tests (`test/bookings-lifecycle.e2e-spec.ts`).

## Slice 6: Frontend Application (React + Vite + TypeScript)
- **Design Intent**: Clean, accessible editorial ticketing UI (`StagePass`) backed 100% by the live API.
- **Structure**: `frontend/src/api/client.ts`, `frontend/src/auth/AuthContext.tsx`, `frontend/src/pages/` (`EventsPage`, `EventDetailPage`, `MyBookingsPage`, `AdminEventsPage`, `LoginPage`, `RegisterPage`), `frontend/src/components/` (`Navbar`, `EventCard`, `FilterBar`, `Pagination`, `StatusBadge`).
- **Test Strategy**: Vitest + React Testing Library unit/interaction tests, `tsc -b --noEmit`, `vite build`, and live browser QA via Antigravity `browser` subagent.

## Slice 7: End-to-End Verification, Security Review & Delivery
- Real-DB full suite, deliberate defect/mutation verification on booking concurrency & cancellation, parallel subagent reviews (`security-db-integrity-reviewer`, `test-quality-auditor`, `independent-implementation-reviewer`), live browser QA, and final documentation.

---

## Escalation Log
*(Empty — updated only if a slice triggers escalation.)*
