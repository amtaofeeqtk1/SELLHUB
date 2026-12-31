# SellHub architecture

## Workspace map

```text
apps/web/                 React, TypeScript, Vite, Tailwind merchant web foundation
  src/app/                React entry point and route shell
  src/components/         Reusable brand and layout components
  src/features/           Reserved for staged features
  src/pages/              Foundation route page
  src/styles/             Design tokens and global CSS
apps/api/                 Express API and PostgreSQL access
  src/db/                 Pool, tenant context helper, and migration runner
  src/middleware/         Reserved for staged API middleware
  migrations/             Versioned SQL schema changes
packages/shared/          Shared package boundary for future validated contracts
docs/                     Architecture and setup notes
```

## Initial data model

The first migration establishes `users`, `businesses`, `business_memberships`, and `stores`; catalog tables (`categories`, `products`, `product_images`); `customers`; `orders` and immutable-at-checkout `order_items`; `inventory_movements`; `payments` for payment attempts; `provider_transactions` for provider-side transactions and verification evidence; `refunds`; append-only `reconciliation_adjustments` and `reconciliation_logs`; durable `webhook_events`; `subscriptions`; and `audit_logs`.

Money columns are integer kobo. Order item unit prices and descriptions are snapshots. Payment attempts, provider transactions, refunds, adjustments, reconciliation events, webhook events, and audit records have distinct rows and lifecycle states so later changes do not erase earlier financial history. Outstanding balance is derived from verified receipts and completed refunds/adjustments rather than trusted client totals.

## Tenant isolation and database roles

Every business-owned row carries `business_id`, with composite foreign keys where needed to prevent cross-business references. PostgreSQL RLS policies check the transaction-local `app.user_id` against active memberships. The API will set this value only after validating the signed-in user's membership, using `SET LOCAL` inside a transaction. This is a second boundary behind explicit server-side authorization.

Deployments must connect with a dedicated application role that is not a superuser and does not have `BYPASSRLS`. Policies are forced for tenant tables. Migration credentials should be separate from runtime credentials in production.

Phase 2 adds `auth_sessions` and `password_reset_tokens` without modifying Phase 1 commerce data. The API stores only digests of random session and reset tokens. A tenant transaction first verifies active membership, then sets transaction-local user and business context on the same checked-out connection used for the protected query. Membership reads in a business scope use the transaction-local business context; callers cannot choose that context until the server has checked membership. Session cookies are HttpOnly, SameSite=Lax, and Secure in production. Unsafe requests require matching Origin and CSRF token.

Registration creates the user, business, owner membership, and store in one transaction. Business insertion omits `RETURNING` because the existing business SELECT RLS policy must not reveal a new row before its owner membership exists. Owner-only role changes cannot target the owner membership. Administrators may add staff, and staff cannot edit business settings or grant access.

## Inventory concurrency

Checkout in a later phase must reserve/decrement stock in a database transaction using a conditional update (`stock_quantity >= requested_quantity`) or row lock. A failed update aborts order creation. Each committed stock change also records an `inventory_movements` row. This avoids a read-then-write race and overselling.

## Paystack webhook handling

The API must register the Paystack route with raw request bytes before any JSON body parser. It will verify the HMAC signature against those exact bytes, persist a uniquely identified event before processing, and process in an idempotent transaction protected by unique provider references/event IDs. Failed processing remains recorded with retry metadata; retries must not duplicate provider transactions, refunds, or order credits. Phase 1 creates the durable event and financial schema; verification and processing come in Phases 7–8.

## Storefront SEO and images

Public storefronts will need per-business title, description, canonical URL, Open Graph/Twitter metadata, and shareable product previews. Public product image URLs will use Cloudinary transformations for responsive dimensions, modern formats, and bounded quality. Since Vite is a client-rendered app, storefront routes should be evaluated for prerendering/SSR before SEO launch; do not assume client-only metadata is sufficient for link crawlers. Implementation is staged with storefront work.

## Cost and deployment

The initial deployment needs one web service, one API service, and one PostgreSQL database. No Redis, queue cluster, or analytics warehouse is required. Use PostgreSQL transactions for current workflows and add background infrastructure only when measured workload warrants it. Keep Cloudinary and Paystack as focused integrations when their phases begin.
