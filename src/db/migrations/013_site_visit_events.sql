CREATE TABLE IF NOT EXISTS site_visit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  ip_address TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT '',
  os_name TEXT NOT NULL DEFAULT '',
  browser_name TEXT NOT NULL DEFAULT '',
  screen_size TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT '',
  user_id UUID,
  user_login TEXT NOT NULL DEFAULT '',
  user_name TEXT NOT NULL DEFAULT '',
  user_role TEXT NOT NULL DEFAULT '',
  tenant_name TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_site_visit_events_created ON site_visit_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_site_visit_events_visitor ON site_visit_events (visitor_id, created_at DESC);
