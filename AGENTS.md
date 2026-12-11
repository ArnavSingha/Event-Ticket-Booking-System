# Project Engineering Invariants (`AGENTS.md`)

This project is an **Event Ticket Booking System** engineered using selected
practices from **Incubyte Bee** spec-driven TDD methodology (ported into
`.agents/skills/` from `incubyte/ai-plugins/bee` v0.6.0 under MIT license; the
full Claude Code Bee plugin runtime is not installed).

## Non-Negotiable Engineering Invariants

1. **Authority & Transparency**
   - `docs/requirements/assumptions.md` is the authoritative record separating
     provisional conversation scope, inferred behavior, and unresolved gaps.
   - Never fabricate requirements, test results, or verification evidence.

2. **Spec-Driven Vertical Slices & Red-Green-Refactor**
   - Work in vertical slices (`docs/plans/implementation-plan.md`).
   - Every behavioral change follows **RED -> GREEN -> REFACTOR**: write a failing
     test first, observe it fail for the expected reason, implement the minimal
     correct code, verify green + regression tests, then refactor.
   - Never weaken assertions or delete tests to make a suite pass.

3. **Architecture & Clean Code**
   - Strict TypeScript across backend (`backend/`) and frontend (`frontend/`).
   - Dependency direction points inward: Controllers -> Services/Use-Cases ->
     Domain rules -> Persistence adapters (Prisma/PostgreSQL).
   - Keep controllers thin (validation, auth context extraction, HTTP mapping).
   - YAGNI: do not introduce interfaces, message queues, or caches without a
     concrete need.

4. **Database Integrity & Concurrency Safety**
   - All schema changes MUST go through version-controlled Prisma migrations.
   - Critical invariants (`booked_seats >= 0`, `booked_seats <= total_seats`,
     non-negative prices, unique user email) MUST be enforced at the PostgreSQL
     schema/constraint level in addition to application validation.
   - Booking creation, booking cancellation, and admin seat additions MUST run
     inside database transactions with row-level locking (`SELECT ... FOR UPDATE`)
     on the target `Event` row so concurrent bookings never oversell.
   - Store monetary amounts in integer minor units (`unitPriceCents`,
     `totalPriceCents`) and snapshot them onto `Booking` at booking creation so
     later event price edits never alter historical bookings.

5. **Security Boundaries**
   - Passwords hashed with Argon2id (or bcrypt >= 12 rounds); never stored or
     logged in plaintext.
   - Public registration ALWAYS creates role `USER`; never accept role from
     request body.
   - Enforce ownership checks on all booking reads and cancellations
     (`booking.userId === currentUser.id`, with explicit admin policy documented).
   - Validate all DTOs strictly (`whitelist: true`, `forbidNonWhitelisted: true`).
   - Never commit secrets or `.env` files.

6. **Git & Workspace Guardrails**
   - Never execute `git commit`, `git push`, or destructive database/filesystem
     operations without explicit user authorization.
