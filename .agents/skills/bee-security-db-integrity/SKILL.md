---
name: bee-security-db-integrity
description: >-
  Use when implementing or reviewing authentication, authorization, ownership
  checks, Prisma migrations, PostgreSQL constraints, or concurrent transactions.
---

# Security & Database Integrity Skill

## 1. Database Invariants & Concurrency

- Enforce critical invariants with **PostgreSQL constraints** inside version-controlled migrations (`CHECK (booked_seats >= 0 AND booked_seats <= total_seats)`, `CHECK (total_seats >= 0)`, `CHECK (price_cents >= 0)`, `CHECK (quantity > 0)`).
- Wrap every seat-mutating operation (create booking, cancel booking, add seats) in a PostgreSQL transaction (`$transaction`) that acquires a row-level lock (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`) before reading availability and updating `booked_seats` or `total_seats`.
- Enforce idempotent/guarded state transitions: cancelling an already `CANCELLED` booking MUST fail safely without decrementing `booked_seats` twice.
- Snapshot `unit_price_cents` and `total_price_cents` at booking time; never join/recompute from `events.price_cents` after creation.

## 2. Security Checklist

- Password hashing with Argon2id (or bcrypt cost >= 12); never return `passwordHash` in any DTO or response.
- Public `/auth/register` always creates `USER`; ignore/reject client-supplied `role`.
- Strict validation pipe (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
- Ownership enforcement: booking detail and cancellation endpoints verify `booking.userId === user.id` (or explicit `ADMIN` policy where documented).
- Security headers (`helmet`), CORS configuration, rate limiting on auth/booking endpoints, and zero secret leakage in logs or errors.
