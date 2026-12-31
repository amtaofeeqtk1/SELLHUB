-- Phase 2 auth state is additive. Existing businesses and commerce data are untouched.
CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  csrf_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_sessions_user_expiry_idx ON auth_sessions(user_id, expires_at);
CREATE INDEX auth_sessions_expiry_idx ON auth_sessions(expires_at);

CREATE TABLE password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens(user_id, expires_at DESC);

-- The API sets this transaction-local value only after checking the caller's active membership.
CREATE POLICY membership_business_read ON business_memberships FOR SELECT
  USING (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);
CREATE POLICY membership_business_insert ON business_memberships FOR INSERT
  WITH CHECK (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);
CREATE POLICY membership_business_update ON business_memberships FOR UPDATE
  USING (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

-- Split business access into explicit operations so a new business can be inserted before its owner membership.
DROP POLICY business_member_access ON businesses;
CREATE POLICY business_member_select ON businesses FOR SELECT USING (EXISTS (
  SELECT 1 FROM business_memberships m WHERE m.business_id = businesses.id AND m.user_id = app_current_user_id() AND m.status = 'active'
));
CREATE POLICY business_member_update ON businesses FOR UPDATE USING (EXISTS (
  SELECT 1 FROM business_memberships m WHERE m.business_id = businesses.id AND m.user_id = app_current_user_id() AND m.status = 'active'
)) WITH CHECK (EXISTS (
  SELECT 1 FROM business_memberships m WHERE m.business_id = businesses.id AND m.user_id = app_current_user_id() AND m.status = 'active'
));
