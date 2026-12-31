# SellHub

Your business. One hub.

SellHub is a WhatsApp-first storefront and payment reconciliation platform for Nigerian merchants. This repository is a TypeScript monorepo containing a React/Vite web app, an Express API, PostgreSQL migrations, and shared contracts.

## Phase 1 foundation

Phase 1 establishes the project structure, build tooling, environment configuration, database connection, initial schema, and global design system. It does not implement authentication, live storefront commerce, payment processing, or merchant data screens.

## Requirements

- Node.js 20.19+ or 22.12+ (Node 24 is supported)
- npm 10+
- PostgreSQL 15+

## Local setup

1. Copy `.env.example` to `.env` and set `DATABASE_URL` for a local PostgreSQL database.
2. Install dependencies with `npm install`.
3. Apply the initial schema with `npm run db:migrate`.
4. Start both services with `npm run dev`.

The web app runs at `http://localhost:5173`; the API health endpoint is `http://localhost:4000/health`. `GET /health` reports whether PostgreSQL can be reached. Never put database credentials in frontend variables; only variables prefixed with `VITE_` are exposed to the browser.

## Commands

- `npm run dev` — run web and API in development
- `npm run build` — build shared package, API, and web app
- `npm run typecheck` — typecheck each workspace
- `npm run db:migrate` — apply pending SQL migrations
- `npm test --workspace @sellhub/api` — run authentication and tenant-isolation integration tests; set `TEST_DATABASE_URL` to a disposable database first

## Project structure

See [`docs/architecture.md`](docs/architecture.md) for the folder map, schema outline, security model, and staged implementation decisions.

## Phase 2 authentication

Phase 2 adds email/password registration and login, bcrypt password hashing, server-managed PostgreSQL sessions, CSRF checks, logout and session invalidation, password reset tokens, business settings, and owner/administrator/staff membership controls. Session and reset tokens are random, stored as SHA-256 digests, and never saved by the browser. Authenticated writes require the configured web Origin and a CSRF token held in memory by the client.

In development, the forgot-password screen displays a local reset link so the flow can be exercised without mail infrastructure. Production reset delivery requires `SMTP_URL` and `SMTP_FROM`; configure them only in the API environment. Sessions default to seven days and can be adjusted with `SESSION_TTL_HOURS` (1–720).

The API runtime database role must be a dedicated non-superuser without `BYPASSRLS`; migrations should use separate credentials in production. Apply migrations using a migration-capable connection before starting the API. Business membership is checked server-side before each tenant transaction sets transaction-local `app.user_id` and `app.business_id` values.
