CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE membership_role AS ENUM ('owner', 'administrator', 'staff');
CREATE TYPE membership_status AS ENUM ('active', 'invited', 'suspended');
CREATE TYPE product_status AS ENUM ('draft', 'active', 'archived');
CREATE TYPE fulfilment_status AS ENUM ('pending', 'processing', 'shipped', 'completed', 'cancelled');
CREATE TYPE payment_attempt_status AS ENUM ('initiated', 'pending', 'verified', 'failed', 'cancelled', 'expired');
CREATE TYPE provider_transaction_status AS ENUM ('pending', 'successful', 'failed', 'reversed', 'unknown');
CREATE TYPE refund_status AS ENUM ('requested', 'pending', 'completed', 'failed', 'cancelled');
CREATE TYPE webhook_processing_status AS ENUM ('received', 'processing', 'processed', 'retryable_failure', 'permanent_failure');
CREATE TYPE reconciliation_status AS ENUM ('matched', 'unmatched', 'underpaid', 'overpaid', 'duplicate', 'refunded', 'adjusted');
CREATE TYPE subscription_status AS ENUM ('trialing', 'active', 'past_due', 'cancelled', 'expired', 'inactive');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  legal_name text,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  phone text,
  email text,
  country_code char(2) NOT NULL DEFAULT 'NG',
  currency char(3) NOT NULL DEFAULT 'NGN',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, currency)
);

CREATE TABLE business_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role membership_role NOT NULL,
  status membership_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, user_id),
  UNIQUE (business_id, user_id, status)
);
CREATE INDEX business_memberships_user_idx ON business_memberships(user_id, status);

CREATE TABLE stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE RESTRICT,
  display_name text NOT NULL,
  description text,
  logo_url text,
  primary_colour char(7) NOT NULL DEFAULT '#087E78' CHECK (primary_colour ~ '^#[0-9A-Fa-f]{6}$'),
  is_published boolean NOT NULL DEFAULT false,
  seo_title text,
  seo_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id),
  UNIQUE (business_id, name)
);

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  category_id uuid,
  name text NOT NULL,
  description text,
  sku text,
  unit_price_kobo bigint NOT NULL CHECK (unit_price_kobo >= 0),
  stock_quantity integer CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
  track_inventory boolean NOT NULL DEFAULT true,
  status product_status NOT NULL DEFAULT 'draft',
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (business_id, id),
  UNIQUE (business_id, sku),
  FOREIGN KEY (business_id, category_id) REFERENCES categories(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX products_business_status_idx ON products(business_id, status, created_at DESC);

CREATE TABLE product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL,
  storage_provider text NOT NULL DEFAULT 'cloudinary',
  storage_key text NOT NULL,
  secure_url text NOT NULL,
  alt_text text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, storage_provider, storage_key),
  FOREIGN KEY (business_id, product_id) REFERENCES products(business_id, id) ON DELETE RESTRICT
);

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  name text NOT NULL,
  phone text NOT NULL,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id)
);
CREATE INDEX customers_business_phone_idx ON customers(business_id, phone);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  customer_id uuid,
  reference text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'NGN',
  fulfilment_status fulfilment_status NOT NULL DEFAULT 'pending',
  subtotal_kobo bigint NOT NULL CHECK (subtotal_kobo >= 0),
  delivery_fee_kobo bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_kobo >= 0),
  discount_kobo bigint NOT NULL DEFAULT 0 CHECK (discount_kobo >= 0),
  total_kobo bigint NOT NULL CHECK (total_kobo >= 0),
  customer_name_snapshot text NOT NULL,
  customer_phone_snapshot text NOT NULL,
  delivery_address_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id),
  UNIQUE (business_id, reference),
  FOREIGN KEY (business_id, customer_id) REFERENCES customers(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX orders_business_created_idx ON orders(business_id, created_at DESC);
CREATE INDEX orders_business_fulfilment_idx ON orders(business_id, fulfilment_status, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL,
  product_id uuid,
  product_name_snapshot text NOT NULL,
  sku_snapshot text,
  unit_price_kobo bigint NOT NULL CHECK (unit_price_kobo >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total_kobo bigint NOT NULL CHECK (line_total_kobo >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (business_id, order_id) REFERENCES orders(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES products(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX order_items_business_order_idx ON order_items(business_id, order_id);

CREATE TABLE inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL,
  quantity_delta integer NOT NULL CHECK (quantity_delta <> 0),
  reason text NOT NULL,
  order_id uuid,
  idempotency_key text,
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, product_id) REFERENCES products(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, order_id) REFERENCES orders(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX inventory_movements_product_idx ON inventory_movements(business_id, product_id, created_at DESC);

-- One payment row represents a single customer payment attempt.
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  provider text NOT NULL DEFAULT 'paystack',
  reference text NOT NULL,
  status payment_attempt_status NOT NULL DEFAULT 'initiated',
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  currency char(3) NOT NULL DEFAULT 'NGN',
  initialized_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  failure_code text,
  failure_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id),
  UNIQUE (provider, reference),
  UNIQUE (business_id, order_id, attempt_number),
  FOREIGN KEY (business_id, order_id) REFERENCES orders(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX payments_business_order_idx ON payments(business_id, order_id, created_at DESC);

-- Immutable provider-side transaction evidence, including unmatched transactions.
CREATE TABLE provider_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  payment_id uuid,
  order_id uuid,
  provider text NOT NULL DEFAULT 'paystack',
  provider_transaction_id text,
  provider_reference text NOT NULL,
  status provider_transaction_status NOT NULL DEFAULT 'pending',
  verified_amount_kobo bigint CHECK (verified_amount_kobo IS NULL OR verified_amount_kobo >= 0),
  currency char(3),
  provider_paid_at timestamptz,
  verified_at timestamptz,
  verification_source text,
  provider_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id),
  UNIQUE (provider, provider_reference),
  UNIQUE (provider, provider_transaction_id),
  FOREIGN KEY (business_id, payment_id) REFERENCES payments(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, order_id) REFERENCES orders(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX provider_transactions_business_order_idx ON provider_transactions(business_id, order_id, created_at DESC);
CREATE INDEX provider_transactions_business_status_idx ON provider_transactions(business_id, status, created_at DESC);

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  provider_transaction_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'paystack',
  provider_refund_id text,
  reference text NOT NULL,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  currency char(3) NOT NULL DEFAULT 'NGN',
  status refund_status NOT NULL DEFAULT 'requested',
  reason text,
  requested_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  provider_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (provider, reference),
  UNIQUE (provider, provider_refund_id),
  FOREIGN KEY (business_id, provider_transaction_id) REFERENCES provider_transactions(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX refunds_business_status_idx ON refunds(business_id, status, requested_at DESC);

CREATE TABLE reconciliation_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL,
  amount_delta_kobo bigint NOT NULL CHECK (amount_delta_kobo <> 0),
  currency char(3) NOT NULL DEFAULT 'NGN',
  reason text NOT NULL,
  idempotency_key text NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, order_id) REFERENCES orders(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX reconciliation_adjustments_order_idx ON reconciliation_adjustments(business_id, order_id, created_at DESC);

CREATE TABLE reconciliation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  order_id uuid,
  provider_transaction_id uuid,
  status reconciliation_status NOT NULL,
  event_type text NOT NULL,
  amount_kobo bigint CHECK (amount_kobo IS NULL OR amount_kobo >= 0),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, order_id) REFERENCES orders(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, provider_transaction_id) REFERENCES provider_transactions(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX reconciliation_logs_business_status_idx ON reconciliation_logs(business_id, status, created_at DESC);

CREATE TABLE webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES businesses(id) ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  payload_sha256 char(64) NOT NULL,
  status webhook_processing_status NOT NULL DEFAULT 'received',
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_retry_at timestamptz,
  locked_at timestamptz,
  processed_at timestamptz,
  last_error_code text,
  last_error_message text,
  received_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);
CREATE INDEX webhook_events_retry_idx ON webhook_events(status, next_retry_at) WHERE status = 'retryable_failure';

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE RESTRICT,
  plan_code text,
  status subscription_status NOT NULL DEFAULT 'inactive',
  trial_ends_at timestamptz,
  current_period_starts_at timestamptz,
  current_period_ends_at timestamptz,
  provider text,
  provider_subscription_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_business_created_idx ON audit_logs(business_id, created_at DESC);

-- RLS is defense in depth. The application must authorize membership before setting app.user_id.
CREATE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;

ALTER TABLE business_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_self_read ON business_memberships FOR SELECT USING (user_id = app_current_user_id());
CREATE POLICY membership_self_insert ON business_memberships FOR INSERT WITH CHECK (user_id = app_current_user_id());

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses FORCE ROW LEVEL SECURITY;
CREATE POLICY business_member_access ON businesses USING (EXISTS (
  SELECT 1 FROM business_memberships m WHERE m.business_id = businesses.id AND m.user_id = app_current_user_id() AND m.status = 'active'
)) WITH CHECK (EXISTS (
  SELECT 1 FROM business_memberships m WHERE m.business_id = businesses.id AND m.user_id = app_current_user_id() AND m.status = 'active'
));
-- Registration creates the business row first, then its owner's membership in the same transaction.
CREATE POLICY business_authenticated_insert ON businesses FOR INSERT WITH CHECK (app_current_user_id() IS NOT NULL);

CREATE FUNCTION enable_business_rls(table_name text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
  EXECUTE format('CREATE POLICY tenant_member_access ON %I USING (EXISTS (SELECT 1 FROM business_memberships m WHERE m.business_id = %I.business_id AND m.user_id = app_current_user_id() AND m.status = ''active'')) WITH CHECK (EXISTS (SELECT 1 FROM business_memberships m WHERE m.business_id = %I.business_id AND m.user_id = app_current_user_id() AND m.status = ''active''))', table_name, table_name, table_name);
END;
$$;

SELECT enable_business_rls('stores');
SELECT enable_business_rls('categories');
SELECT enable_business_rls('products');
SELECT enable_business_rls('product_images');
SELECT enable_business_rls('customers');
SELECT enable_business_rls('orders');
SELECT enable_business_rls('order_items');
SELECT enable_business_rls('inventory_movements');
SELECT enable_business_rls('payments');
SELECT enable_business_rls('provider_transactions');
SELECT enable_business_rls('refunds');
SELECT enable_business_rls('reconciliation_adjustments');
SELECT enable_business_rls('reconciliation_logs');
SELECT enable_business_rls('subscriptions');
SELECT enable_business_rls('audit_logs');

ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events FORCE ROW LEVEL SECURITY;
CREATE POLICY webhook_event_tenant_read ON webhook_events FOR SELECT USING (
  business_id IS NOT NULL AND EXISTS (SELECT 1 FROM business_memberships m WHERE m.business_id = webhook_events.business_id AND m.user_id = app_current_user_id() AND m.status = 'active')
);

DROP FUNCTION enable_business_rls(text);
