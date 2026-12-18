CREATE TABLE IF NOT EXISTS email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL DEFAULT '',
  recipient_name TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  login_preview TEXT NOT NULL DEFAULT '',
  message_body TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'SENT_LOGGED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_tenant_time
  ON email_outbox (tenant_id, created_at DESC);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS telegram_username TEXT NOT NULL DEFAULT '';

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS created_by_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_role TEXT NOT NULL DEFAULT '';

ALTER TABLE operator_tasks
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS target_role TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  ALTER TABLE operator_tasks DROP CONSTRAINT IF EXISTS operator_tasks_task_type_check;
  ALTER TABLE operator_tasks
    ADD CONSTRAINT operator_tasks_task_type_check
    CHECK (task_type IN ('MONITORING', 'SANITATION', 'LAB_SAMPLE', 'GENERAL'));
EXCEPTION WHEN others THEN
  NULL;
END $$;
