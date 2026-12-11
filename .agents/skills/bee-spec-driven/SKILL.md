---
name: bee-spec-driven
description: >-
  Ported from Incubyte Bee v0.6.0 (MIT License). Use for spec-driven
  engineering: risk triage, vertical slicing, testable acceptance criteria,
  prescriptive slice planning, and hard floors on high-risk surfaces.
---

# Bee Spec-Driven Engineering (Antigravity Port)

*Adapted from `incubyte/ai-plugins/bee` v0.6.0 (`start`, `spec-writing`, `planner`, `plan-implementer`), Copyright (c) 2026 Incubyte (MIT License).*

## 1. Risk Triage & Process Tier

- Classify every feature or slice by **Risk** (`LOW`, `MODERATE`, `HIGH`) and **High-Risk Surfaces**:
  - `auth` (registration, login, sessions, JWT)
  - `authorization` (RBAC, route guards, ownership checks)
  - `payment / pricing` (price snapshots, totals)
  - `security` (crypto, input sanitization, rate limiting)
  - `migrations / concurrency` (schema constraints, transactional seat locking)
- Any work touching a high-risk surface floors to **full** tier: spec + acceptance criteria + prescriptive plan + end-of-spec multi-dimension review + real verification.

## 2. Spec & Vertical Slicing Rules

- Slice **vertically** by user-visible capability (API + validation + domain + DB + UI), never horizontally by technical layer.
- Each Acceptance Criterion (AC) MUST test one observable behavior in one sentence without implementation details.
- Include explicit error, boundary, concurrency, and security ACs for `HIGH` risk slices.
- Explicitly capture **Out of Scope** items and record unresolved ambiguities in `docs/requirements/assumptions.md`.

## 3. Prescriptive Planning & Hard Floors

- Before coding a slice, ensure `docs/plans/implementation-plan.md` defines:
  1. Slice ID & ACs
  2. Design intent & single-responsibility boundary
  3. Module/class/method signatures (no bodies)
  4. Collaborators & inward dependency direction
  5. Control-flow & error outline
  6. Test strategy (unit / integration / concurrency / E2E)
  7. Hard floor markings (`>= high-rigor review`) for any high-risk surface.
- Never execute automated git commits without explicit user permission.
