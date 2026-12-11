# Risk Register

| ID | Risk | Likelihood | Impact | Mitigation | Status |
|---|---|---|---|---|---|
| R1 | Original assignment PDF/spec missing from workspace & bounded local folders | Confirmed | High | Documented in `docs/requirements/assumptions.md`; built against verified provisional scope using conservative defaults. | Active / Disclosed |
| R2 | Overselling tickets under concurrent requests | Medium | Critical | PostgreSQL `SELECT ... FOR UPDATE` inside `$transaction` + DB `CHECK (booked_seats <= total_seats)` + parallel concurrency integration test. | Mitigated in design |
| R3 | Price drift / retro-active mutation on historical bookings | Low | High | Snapshot `unitPriceCents` & `totalPriceCents` at booking creation; dedicated integration test mutating event price afterward. | Mitigated in design |
| R4 | IDOR / unauthorized access or cancellation of another user's booking | Medium | Critical | Explicit ownership guard (`booking.userId === user.id`), strict JWT + RBAC guards, negative IDOR integration tests. | Mitigated in design |
| R5 | Double cancellation restoring seats twice | Medium | High | Atomic transaction verifying `booking.status === 'CONFIRMED'` before decrementing `bookedSeats` + `409 Conflict` on repeat cancel. | Mitigated in design |
| R6 | Public signup role escalation (`role: 'ADMIN'`) | Medium | Critical | `RegisterDto` omits `role` with `forbidNonWhitelisted: true`; service hardcodes `Role.USER`. | Mitigated in design |
