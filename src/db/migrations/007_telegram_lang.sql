CREATE TABLE IF NOT EXISTS telegram_chat_prefs (
  chat_id TEXT PRIMARY KEY,
  lang TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz', 'ru', 'en')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telegram_bot_state (
  id INTEGER PRIMARY KEY DEFAULT 1,
  last_update_id BIGINT NOT NULL DEFAULT 0
);

INSERT INTO telegram_bot_state (id, last_update_id)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE registration_requests
  ADD COLUMN IF NOT EXISTS telegram_lang TEXT NOT NULL DEFAULT 'uz';

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS telegram_lang TEXT NOT NULL DEFAULT 'uz';
