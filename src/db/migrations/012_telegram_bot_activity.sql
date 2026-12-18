CREATE TABLE IF NOT EXISTS telegram_bot_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id TEXT NOT NULL,
  telegram_username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  language_code TEXT NOT NULL DEFAULT 'uz',
  event_type TEXT NOT NULL,
  action_text TEXT NOT NULL DEFAULT '',
  session_code TEXT NOT NULL DEFAULT '',
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tg_bot_events_created ON telegram_bot_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tg_bot_events_chat ON telegram_bot_events (chat_id, created_at DESC);

CREATE TABLE IF NOT EXISTS telegram_owner_auth (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_chat_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('OTP', 'WEB_LINK', 'WEB_SESSION')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tg_owner_auth_hash ON telegram_owner_auth (token_hash, expires_at);
