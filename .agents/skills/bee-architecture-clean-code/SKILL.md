---
name: bee-architecture-clean-code
description: >-
  Ported from Incubyte Bee v0.6.0 (MIT License). Use when designing modules,
  checking dependency direction, refactoring, or applying SRP, DRY, YAGNI, and
  Kent Beck's four rules of simple design.
---

# Bee Architecture & Clean Code (Antigravity Port)

*Adapted from `incubyte/ai-plugins/bee` v0.6.0 (`clean-code`, `architecture-patterns`), Copyright (c) 2026 Incubyte (MIT License).*

## 1. Architecture & Dependency Direction

- Use modular layered/MVC architecture with pure domain rules where complexity warrants it:
  - **Controllers / HTTP Adapters**: Parse/validate DTOs, extract auth user, call use-case/service, map HTTP responses. Zero business logic or raw SQL.
  - **Services / Domain**: Enforce invariants (pricing snapshot, capacity rules, ownership, state transitions).
  - **Persistence**: Prisma + PostgreSQL transactions and constraints.
- Inner domain logic MUST NOT import HTTP/framework/request objects.

## 2. Clean Code Rules

- **Kent Beck's Four Rules** (in priority order):
  1. Passes the tests
  2. Reveals intention
  3. No duplication (DRY on knowledge, extract at 3rd occurrence or shared domain rule)
  4. Fewest elements (YAGNI — no speculative interfaces or factories for single implementations).
- **Small single-purpose functions**: Shallow nesting, early returns, one level of abstraction.
- **Explicit errors**: Domain exceptions (`InsufficientSeatsError`, `BookingAlreadyCancelledError`, `EventNotPublishedError`) mapped cleanly at the HTTP boundary; never swallow errors.
