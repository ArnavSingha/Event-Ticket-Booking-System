# Test & Verification Results

> Results below reflect actual commands executed on Windows (`Node v24.13.1`, `Docker 29.9.2`, `PostgreSQL 16-alpine` on `127.0.0.1:5433`, `Docker Compose v5.6.1`) against the authoritative assessment compliance build.

---

## 1. Backend Verification

| Check | Command | Result | Details |
|---|---|---|---|
| TypeScript check | `npm run typecheck` (`tsc --noEmit`) | **PASS** | 0 errors (strict mode, includes `src/`, `test/`, `prisma/`) |
| ESLint | `npm run lint` (`eslint "{src,test}/**/*.ts"`) | **PASS** | 0 errors, 0 warnings |
| Unit tests | `npm run test:unit` | **PASS** | 10 suites, **36 tests passed** (`events.service.spec.ts` validating whitespace search omission, `event-rules.spec.ts` validating `normalizeEventCode`, `booking-rules.spec.ts` validating owner-only `assertBookingOwner` vs `assertBookingAccess`, `request-id.middleware.spec.ts`, `auth.service.spec.ts`, `roles.guard.spec.ts`, `date-utils.spec.ts`, `jwt-secret.util.spec.ts`, `env.util.spec.ts`, `prisma/seed.spec.ts`) |
| DB guard unit tests | `npm run test:db-guard` | **PASS** | 1 suite, 2 tests passed (`test/test-db-guard.spec.ts`) |
| Real-DB E2E & Compliance | `npm run test:e2e` (`node scripts/run-e2e.mjs`) | **PASS** | **8 suites, 27 tests passed** against isolated `event_booking_test` (includes `test/assessment-compliance.e2e-spec.ts`, `events-admin.e2e-spec.ts`, `events-query.e2e-spec.ts`, `bookings-lifecycle.e2e-spec.ts`, `bookings-idempotency.e2e-spec.ts`, `bookings-concurrency.e2e-spec.ts`, `auth.e2e-spec.ts`, `db-constraints.e2e-spec.ts`) |
| Production build | `npm run build` | **PASS** | `nest build && tsc -p tsconfig.seed.json` -> `dist/main.js`, `dist/prisma/seed.js`, `dist/prisma/seed-logic.js` |

---

## 2. Frontend Verification

| Check | Command | Result | Details |
|---|---|---|---|
| TypeScript check | `npm run typecheck` (`tsc -b --noEmit`) | **PASS** | 0 errors (strict mode) |
| ESLint | `npm run lint` (`eslint .`) | **PASS** | 0 errors, **0 warnings** |
| Unit & Component tests | `npm test` (`vitest run`) | **PASS** | 10 files, **57 tests passed** (`AdminEventsPage.test.tsx` covering `eventCode` creation/display, category/currency inline editing, date-order validation, edit-panel closure on cancel, page step-back on delete, KPI overview strip, collapsible create panel, and two-step event deletion; `EventsPage.test.tsx` covering `eventCode` rendering, category quick-pills, active filter chips, `fromDate`/`toDate`/`minPriceCents`/`maxPriceCents`/`currency` filters, currency-only filtering, decimal precision guard, and disabled Book CTA on sold-out/started cards; `EventDetailPage.test.tsx` including stepper sync and barcode pass; `AuthContext.test.tsx`; `AuthPages.test.tsx`; `MyBookingsPage.test.tsx` including perforated pass, segmented status tabs, and page step-back on cancel; `UiPrimitives.test.tsx`; `BrandSwatchesPage.test.tsx`; `scripts/e2e-target-guard.test.ts`; `format.test.ts`) |
| Production build | `npm run build` (`tsc -b && vite build`) | **PASS** | Tailwind CSS v4 + Vite bundle emitted cleanly (`38.67 kB` CSS, `354.91 kB` JS + self-hosted Geist / Geist Mono / Inter `.woff2` fonts) |

---

## 3. Docker Compose, Playwright E2E, Screenshots, Prompts & Clean ZIP

- `docker compose up -d --build --wait`: **PASS**
  - `event-booking-postgres` (`127.0.0.1:5433`): `Up (healthy)`
  - `event-booking-backend` (`127.0.0.1:3001`): `Up (healthy)` (`USER node`)
  - `event-booking-frontend` (`127.0.0.1:5173`): `Up (healthy)`
- `docker compose exec -T backend node dist/prisma/seed.js`: **PASS** (`Seed completed for admin@stagepass.dev and user@stagepass.dev`).
- Live HTTP endpoints (`http://127.0.0.1:3001/api/health`, `http://127.0.0.1:5173/`, `http://127.0.0.1:5173/api/events/search?search=SYNTH-2027`): all returned HTTP `200`.
- **Isolated Playwright Browser E2E (`cd frontend && npm run test:e2e`)**: **PASS** (`3/3` Playwright tests passed against freshly built backend `127.0.0.1:3002` + `event_booking_test` and Vite `127.0.0.1:4173`; dev DB `event_booking` verified intact at `users=4`, `events=5`, `bookings=0`):
  - `1280×800` desktop attendee, idempotency key recovery on `/api/events/:id/book`, cancellation, admin create (`eventCode`), add seats (`/add-seats`), edit (`PUT`), and delete (`DELETE`) (`0` console/page/network errors).
  - `390×844` and `320×568` mobile viewports (`0` horizontal overflow, `0` console/page/network errors).
- **Application Screenshots (`screenshots/`)**: 6 real Playwright Chromium screenshots (`01-events-dashboard.png` .. `06-admin-create-edit-delete.png`) captured and embedded in `README.md`.
- **AI Prompt History (`prompts/`)**: Main Antigravity session and all 7 subagent transcripts exported verbatim with local paths and `.env` secrets redacted (`SECRET_LEAKS=NONE`); missing external ChatGPT web export explicitly disclosed in `prompts/chatgpt-session-status.md`.
- **Clean Source Archive (`release/stagepass-source-release.zip`)**: regenerated cleanly and verified via fresh extraction + `npm ci` + checks/builds cleanly.
