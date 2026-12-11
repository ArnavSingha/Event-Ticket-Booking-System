# ADR-001: Modular Monolith Stack (NestJS, Prisma, PostgreSQL, React/Vite)

- **Status**: Accepted
- **Context**: We need a strict-TypeScript backend with strong validation, RBAC guards, relational transactions, and a responsive SPA frontend, runnable locally via Docker Compose.
- **Alternatives Considered**:
  1. Express + raw `pg` + Next.js (less structured DI/guards, extra SSR complexity unneeded here).
  2. NestJS + Prisma + PostgreSQL + React/Vite (clear modular boundaries, first-class DTO validation, versioned migrations, fast Vite dev/build).
- **Decision**: Use NestJS + TypeScript (strict) + Prisma + PostgreSQL 16 + React + Vite + TypeScript.
- **Consequences**: Clean separation between API and UI; SQL migrations remain version-controlled alongside Prisma schema; zero premature microservices or message brokers.
