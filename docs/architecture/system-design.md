# System Design — Event Ticket Booking System

## 1. Architecture Overview

Related ADRs: [ADR-001 (Stack)](adr/ADR-001-tech-stack-modular-monolith.md) · [ADR-002 (Concurrency)](adr/ADR-002-concurrency-pessimistic-row-locking.md) · [ADR-003 (Seats & Price Snapshots)](adr/ADR-003-capacity-pool-and-price-snapshot.md).

The system is a modular monolith backend (**NestJS + TypeScript + Prisma + PostgreSQL**) paired with a single-page frontend (**React + Vite + TypeScript + Tailwind CSS v4**), orchestrated locally via **Docker Compose**.

```mermaid
flowchart LR
  User["User / Admin Browser"] -->|"HTTPS / JSON (REST /api + /api/v1)"| FE["React + Vite + Tailwind SPA"]
  FE -->|"Bearer JWT + JSON"| API["NestJS API Gateway & ValidationPipe"]

  subgraph Backend["NestJS Modular Monolith"]
    API --> AuthMod["AuthModule (JWT, Argon2id, RBAC Guards)"]
    API --> EventsMod["EventsModule (Catalog, Search/Filter, Admin Seat Ops)"]
    API --> BookingsMod["BookingsModule (Atomic Booking, Snapshot, Cancel)"]
    API --> HealthMod["HealthModule (DB Probe)"]

    AuthMod --> PrismaSvc["PrismaService"]
    EventsMod --> PrismaSvc
    BookingsMod --> PrismaSvc
    HealthMod --> PrismaSvc
  end

  PrismaSvc -->|"SQL Transactions + SELECT FOR UPDATE + CHECK Constraints"| PG[("PostgreSQL 16")]
```

## 2. Module & Dependency Boundaries

- **AuthModule** (`backend/src/auth/`): Registration, login, `GET /me`, JWT strategy, `JwtAuthGuard`, `RolesGuard`. Public registration always creates `USER`.
- **EventsModule** (`backend/src/events/`): Admin event CRUD (with normalized unique `eventCode`, `PUT`/`PATCH`, and history-safe `DELETE`), atomic `addSeats`, public listing/search (`GET /api/events` & `/api/events/search`) with filtering/pagination, visibility guard (`DRAFT` hidden from non-admins).
- **BookingsModule** (`backend/src/bookings/`): Atomic booking creation (`SELECT ... FOR UPDATE` on `events` row + mandatory `Idempotency-Key`), price snapshotting, user booking list, owner-or-admin booking detail read, strictly owner-only cancellation.
- **PrismaModule** (`backend/src/prisma/`): Managed `PrismaClient` lifecycle (`onModuleInit` / `onModuleDestroy`) and clean shutdown hooks.
- **Common** (`backend/src/common/`): Domain error filter / consistent JSON error envelope, pagination DTOs, security config.

### Dependency Direction
`Controllers (HTTP + DTOs + Guards) -> Services (Use-cases + Transactions) -> Pure Domain Helpers (Pricing/Capacity Rules) -> Prisma / PostgreSQL`.
Controllers never import `PrismaService` directly; domain helpers never import NestJS HTTP classes.

## 3. Concurrency & Transaction Flow (Booking & Cancellation)

```mermaid
sequenceDiagram
  participant C1 as Client A (qty=3)
  participant C2 as Client B (qty=3)
  participant S as BookingsService
  participant DB as PostgreSQL (events + bookings)

  par Concurrent Requests (4 seats left)
    C1->>S: POST /bookings
  and
    C2->>S: POST /bookings
  end

  S->>DB: BEGIN TX + SELECT * FROM events WHERE id=$1 FOR UPDATE (Client A acquires row lock)
  Note over C2,DB: Client B blocks at FOR UPDATE until Client A commits
  DB-->>S: event (totalSeats=10, bookedSeats=6, priceCents=2500)
  S->>DB: UPDATE events SET booked_seats = 9 WHERE id=$1
  S->>DB: INSERT INTO bookings (unit_price_cents=2500, total_price_cents=7500, status='CONFIRMED')
  S->>DB: COMMIT
  S-->>C1: 201 Created

  DB-->>S: Client B wakes with fresh row (totalSeats=10, bookedSeats=9)
  Note over S: 9 + 3 = 12 > 10 -> InsufficientSeatsException
  S->>DB: ROLLBACK
  S-->>C2: 409 Conflict (Only 1 seat remaining)
```

## 4. Security & Observability

- **Password Security**: Argon2id hashing (`argon2` library); `passwordHash` stripped via explicit response mappers.
- **Validation**: Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- **Guards**: `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(Role.ADMIN)` on admin mutations; explicit authorization separation between read (`booking.userId === user.id || user.role === Role.ADMIN`) and cancellation (`booking.userId === user.id`, owner-only).
- **HTTP Hardening**: `helmet`, strict CORS origin policy (wildcard `*` never paired with `credentials: true`), `@nestjs/throttler` global rate limiting plus stricter per-route `@Throttle` on `/auth/register` and `/auth/login`, `JWT_SECRET >= 32` chars enforced at startup (`algorithms: ['HS256']` pinned).
- **Centralized Error Contract**: Global `AllExceptionsFilter` maps `DomainError` subclasses (`DomainValidationError -> 400`, `DomainForbiddenError -> 403`, `DomainNotFoundError -> 404`, `DomainConflictError -> 409`) and `HttpException` / unexpected errors into a uniform JSON envelope: `{ statusCode, error, code, message, timestamp, path, requestId? }`.
- **Observability**: `RequestIdMiddleware` (`x-request-id` + `AsyncLocalStorage`) paired with `StructuredLogger` emitting JSON lines `{ timestamp, level, context, message, requestId?, trace? }` on auth failures, RBAC denials, idempotency replays, booking creation/cancellation, seat additions, and health probe failures.
- **Stateless JWT Revocation Trade-off**: Access tokens (`1h`) are stateless; if an admin is demoted while holding an unexpired token, `JwtStrategy.validate` re-fetches current `role` from PostgreSQL on each request, while full pre-expiry token revocation (logout invalidation) requires adding a token denylist / refresh rotation.
