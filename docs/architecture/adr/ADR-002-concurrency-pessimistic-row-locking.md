# ADR-002: Concurrency-Safe Booking via Pessimistic Row Locking & DB Constraints

- **Status**: Accepted
- **Context**: Concurrent booking requests for the last remaining seats on an event must never oversell, and concurrent cancellations or seat additions must not suffer lost updates on `bookedSeats` / `totalSeats`.
- **Alternatives Considered**:
  1. Application-level read-then-write without locking (vulnerable to TOCTOU race conditions).
  2. Optimistic concurrency control with `version` column + retry loop (adds client/server retry complexity under hot contention).
  3. PostgreSQL transaction with `SELECT ... FROM events WHERE id = $1 FOR UPDATE` + DB `CHECK (booked_seats >= 0 AND booked_seats <= total_seats)`.
- **Decision**: Use pessimistic row-level locking (`SELECT ... FOR UPDATE`) inside `prisma.$transaction` for booking creation, booking cancellation, and admin seat addition, backed by PostgreSQL `CHECK` constraints.
- **Consequences**: Concurrent mutations to the *same* event serialize cleanly at the database row level with zero oversell and zero lost updates, while mutations to *different* events proceed in parallel. Future scaling beyond single-DB throughput can partition or queue per hot event if telemetry ever shows lock contention.
