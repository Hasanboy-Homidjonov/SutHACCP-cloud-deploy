ALTER TABLE registration_requests
  ADD COLUMN IF NOT EXISTS desired_login TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS telegram_username TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS telegram_session_code TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS telegram_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_reg_requests_login
  ON registration_requests (LOWER(desired_login));

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS telegram_username TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS telegram_verifications (
  session_code TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL DEFAULT '',
  telegram_username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
