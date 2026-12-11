# Data Model — Event Ticket Booking System

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
  USER ||--o{ EVENT : "creates (admin)"
  USER ||--o{ BOOKING : "places"
  EVENT ||--o{ BOOKING : "receives"

  USER {
    uuid id PK
    string email UK
    string name
    string password_hash
    enum role "USER | ADMIN"
    datetime created_at
    datetime updated_at
  }

  EVENT {
    uuid id PK
    string event_code UK
    string title
    text description
    string venue
    string city
    enum category
    datetime starts_at "TIMESTAMPTZ(3)"
    datetime ends_at "TIMESTAMPTZ(3)"
    int price_cents "CHECK >= 0"
    string currency
    int total_seats "CHECK >= 1"
    int booked_seats "CHECK >= 0 AND <= total_seats"
    enum status "DRAFT | PUBLISHED | CANCELLED"
    uuid created_by_id FK
    datetime created_at
    datetime updated_at
  }

  BOOKING {
    uuid id PK
    string booking_code UK
    uuid user_id FK
    uuid event_id FK
    int quantity "CHECK >= 1"
    int unit_price_cents "CHECK >= 0"
    int total_price_cents "CHECK >= 0"
    string currency
    string idempotency_key "nullable, UK(user_id, idempotency_key)"
    string request_hash
    enum status "CONFIRMED | CANCELLED"
    datetime cancelled_at "TIMESTAMPTZ(3)"
    datetime created_at "TIMESTAMPTZ(3)"
    datetime updated_at "TIMESTAMPTZ(3)"
  }
```

## 2. Database-Level Constraints (Enforced via SQL Migration)

In addition to Prisma types/foreign keys, the initial SQL migration adds PostgreSQL `CHECK` constraints so invariants cannot be violated even by bugs or direct SQL:

1. `events_price_non_negative`: `CHECK (price_cents >= 0)`
2. `events_total_seats_positive`: `CHECK (total_seats >= 1)`
3. `events_booked_seats_bounds`: `CHECK (booked_seats >= 0 AND booked_seats <= total_seats)`
4. `events_valid_dates`: `CHECK (ends_at > starts_at)`
5. `bookings_quantity_positive`: `CHECK (quantity >= 1)`
6. `bookings_prices_non_negative`: `CHECK (unit_price_cents >= 0 AND total_price_cents >= 0)`
7. `bookings_total_matches_unit_qty`: `CHECK (total_price_cents = unit_price_cents * quantity)`
8. `bookings_idempotency_pair`: `CHECK ((idempotency_key IS NULL AND request_hash IS NULL) OR (idempotency_key IS NOT NULL AND request_hash IS NOT NULL))`
9. `events_event_code_format`: `CHECK (event_code = UPPER(BTRIM(event_code)) AND char_length(event_code) >= 3 AND char_length(event_code) <= 32)`

## 3. Referential Integrity & Indexing Strategy

- Foreign keys (`Event.createdById -> User.id`, `Booking.userId -> User.id`, `Booking.eventId -> Event.id`) use `ON DELETE RESTRICT` to preserve financial/booking audit history.
- Related ADRs: [ADR-001](adr/ADR-001-tech-stack-modular-monolith.md), [ADR-002](adr/ADR-002-concurrency-pessimistic-row-locking.md), [ADR-003](adr/ADR-003-capacity-pool-and-price-snapshot.md).

- `users(email)`: Unique index for fast login & duplicate check.
- `events(event_code)`: Unique index (`events_event_code_key`) enforcing normalized uppercase event codes.
- `events(status, starts_at)`: Composite index for default public listing (`WHERE status = 'PUBLISHED' ORDER BY starts_at ASC`).
- `events(category, status, starts_at)`: Filter queries by category.
- `events(city)`: Filter queries by city.
- `bookings(user_id, created_at DESC)`: Fast user booking history pagination without N+1 queries.
- `bookings(event_id, status)`: Admin event booking reporting.
- `bookings(booking_code)`: Unique index for reference lookup.
