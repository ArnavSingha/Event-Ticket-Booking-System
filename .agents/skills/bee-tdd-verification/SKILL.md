---
name: bee-tdd-verification
description: >-
  Ported from Incubyte Bee v0.6.0 (MIT License). Use for Red-Green-Refactor TDD,
  outside-in double-loop testing, risk-aware test depth, and verification gates.
---

# Bee TDD & Verification (Antigravity Port)

*Adapted from `incubyte/ai-plugins/bee` v0.6.0 (`tdd-practices`, `slice-builder`), Copyright (c) 2026 Incubyte (MIT License).*

## 1. Red-Green-Refactor Cycle

1. **RED**: Write failing test(s) covering the slice's acceptance criteria. Run the scoped test command and con
firm it fails for the intended behavioral reason (not syntax/import noise unless the symbol doesn't exist yet).
2. **GREEN**: Write the minimum clean code to satisfy the failing tests.
3. **REFACTOR**: Eliminate duplication, improve naming, enforce SRP and dependency direction while keeping tests green.
4. **REGRESSION**: Run all relevant unit + integration tests before advancing to the next slice.

## 2. Outside-In Double-Loop

- **Outer loop**: HTTP / E2E / DB integration test at the boundary (stays RED until wired).
- **Inner loop**: Fast isolated unit tests for pure domain rules, validation, and pricing/capacity invariants.

## 3. Test Quality Rules

- Test **behavior**, not internal implementation details; tests should survive refactoring.
- Name tests after the scenario (`rejects_booking_when_requested_seats_exceed_availability`).
- One reason to fail per test; independent state; no reliance on system clock or test ordering.
- Never weaken or delete an assertion to force green.
- For high-risk rules (concurrency locking, price snapshots, RBAC/IDOR), verify with real PostgreSQL integration tests and deliberate defect/mutation checks.
