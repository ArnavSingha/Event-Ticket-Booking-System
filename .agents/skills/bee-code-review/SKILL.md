---
name: bee-code-review
description: >-
  Ported from Incubyte Bee v0.6.0 (MIT License). Use for independent
  end-of-spec multi-dimension reviews: correctness, coupling/change amplifiers,
  security, test quality, observability, and risk-aware ship assessment.
---

# Bee Code Review & Final Gate (Antigravity Port)

*Adapted from `incubyte/ai-plugins/bee` v0.6.0 (`code-review`, `reviewer`, `review-coupling`), Copyright (c) 2026 Incubyte (MIT License).*

## Review Dimensions

1. **Spec & AC Coverage**: Every acceptance criterion has real passing tests.
2. **Correctness & Data Integrity**: Edge cases, transactions, locking, snapshots, rollbacks.
3. **Security**: Auth, RBAC, IDOR/ownership, DTO validation, secret handling.
4. **Structural Coupling**: Dependency direction, change amplifiers (duplicated roles/enums/conditionals), cross-module boundary leaks.
5. **Test Quality**: Behavior-driven naming, independence, real DB integration + concurrency tests, no tautological mocks.
6. **Observability**: Structured logging at key failures and transitions without leaking PII/secrets.

## Severity & Resolution

- **Critical / HIGH**: Must fix before delivery and re-verify with actual test execution.
- **Suggestion / MED**: Fix if clean/localized, otherwise document.
- **Nitpick / LOW**: Note if minor.
