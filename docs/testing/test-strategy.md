# Test Strategy

## Layered Pyramid

1. **Unit Tests (Fast, Isolated — Jest / Vitest)**
   - Pure domain rules (`event-rules.ts`, `booking-rules.ts`): date bounds, capacity invariants, price snapshot math, cancellation eligibility.
   - Guard/auth logic (`RolesGuard`, ownership checks).
   - Frontend validation & formatting helpers + key interactive UI tests (Vitest + React Testing Library).
2. **Database & API Integration Tests (Real PostgreSQL 16 — Jest + Supertest)**
   - Executed against a real PostgreSQL instance migrated via Prisma (`prisma migrate deploy`), NOT mocked Prisma clients.
   - Covers every endpoint, HTTP status code, DTO validation rejection, DB `CHECK` constraint enforcement, and transaction rollback.
3. **Concurrency & Race-Condition Tests (Real PostgreSQL)**
   - Parallel `Promise.all` bursts of booking requests competing for the final remaining seats (`e.g. 10 concurrent requests for 3 seats`), verifying exact sum of `CONFIRMED` seats <= `totalSeats` and deterministic `409 Conflict` responses.
   - Concurrent cancellation + booking interleaving and double-cancellation race checks.
4. **Security & Authorization Tests**
   - Unauthenticated access (`401`), `USER` calling `ADMIN` routes (`403`), IDOR read/cancel on another user's booking (`403`), signup role injection (`400` / ignored), mass-assignment extra fields (`400` via `forbidNonWhitelisted`).
5. **Deliberate Defect / Mutation Check**
   - Temporarily introduce a defect in critical concurrency/snapshot/cancellation logic in an isolated check, verify the test suite catches it, then revert cleanly.
6. **Live Browser Verification (Antigravity `browser` subagent)**
   - Start real PostgreSQL + NestJS API + React/Vite frontend; verify registration, login, search/filter/pagination, booking flow, cancellation, admin event creation & seat addition, console errors, failed network requests, and mobile + desktop responsiveness.
