-- HACCP & IoT Dairy Monitoring Platform - Initial PostgreSQL Schema
-- All business tables include tenant_id for strict server-side multi-tenant isolation.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Tenants & Organization
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  stir_code TEXT NOT NULL,
  legal_address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'BLOCKED')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Tashkent',
  locale TEXT NOT NULL DEFAULT 'uz',
  retention_days INTEGER NOT NULL DEFAULT 1825 CHECK (retention_days >= 30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS registration_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  stir_code TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT DEFAULT '',
  site_type TEXT NOT NULL DEFAULT 'Zavod',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  line_id UUID REFERENCES lines(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  equipment_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

-- 2. Users, Roles, Memberships, Sessions
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  login TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_code_hint TEXT DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_count INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'PLATFORM_ADMIN',
    'TENANT_ADMIN',
    'DIRECTOR',
    'HACCP_MANAGER',
    'TECHNOLOGIST',
    'LAB_STAFF',
    'OPERATOR',
    'AUDITOR'
  )),
  assigned_line_ids UUID[] NOT NULL DEFAULT '{}',
  access_expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED', 'ACTIVE', 'BLOCKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  mfa_verified BOOLEAN NOT NULL DEFAULT TRUE,
  ip_address TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Interactive HACCP Guide Progress
CREATE TABLE IF NOT EXISTS haccp_guide_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  step_key TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT DEFAULT '',
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, step_key)
);

-- 4. Products, Process Flows & Batch Traceability
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('MILK', 'QATIQ', 'KEFIR', 'YOGURT', 'TVOROG', 'OTHER')),
  shelf_life_days INTEGER NOT NULL DEFAULT 7,
  storage_temp_min NUMERIC(6,2) DEFAULT 2,
  storage_temp_max NUMERIC(6,2) DEFAULT 6,
  intended_use TEXT DEFAULT '',
  allergens TEXT DEFAULT 'Sut va sut oqsillari (laktoza)',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS process_flow_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'ARCHIVED')),
  diagram_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  verified_onsite_at TIMESTAMPTZ,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, product_id, version_no)
);

CREATE TABLE IF NOT EXISTS process_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  flow_version_id UUID NOT NULL REFERENCES process_flow_versions(id) ON DELETE CASCADE,
  stage_order INTEGER NOT NULL,
  stage_code TEXT NOT NULL,
  name TEXT NOT NULL,
  inputs TEXT DEFAULT '',
  outputs TEXT DEFAULT '',
  equipment_notes TEXT DEFAULT '',
  is_ccp_candidate BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS raw_milk_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
  batch_code TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  quantity_liters NUMERIC(12,2) NOT NULL,
  temp_c NUMERIC(6,2) NOT NULL,
  organoleptic_ok BOOLEAN NOT NULL DEFAULT TRUE,
  antibiotic_test_ok BOOLEAN NOT NULL DEFAULT TRUE,
  acidity_t NUMERIC(6,2),
  density NUMERIC(6,3),
  fat_pct NUMERIC(5,2),
  status TEXT NOT NULL DEFAULT 'ACCEPTED' CHECK (status IN ('ACCEPTED', 'HOLD', 'REJECTED')),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, batch_code)
);

CREATE TABLE IF NOT EXISTS production_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
  line_id UUID REFERENCES lines(id) ON DELETE SET NULL,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  raw_milk_batch_id UUID REFERENCES raw_milk_batches(id) ON DELETE SET NULL,
  batch_code TEXT NOT NULL,
  planned_qty NUMERIC(12,2) NOT NULL,
  actual_qty NUMERIC(12,2),
  unit TEXT NOT NULL DEFAULT 'kg',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  expiry_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'RELEASED', 'HOLD', 'REWORK', 'DISPOSED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, batch_code)
);

CREATE TABLE IF NOT EXISTS shipment_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  production_batch_id UUID NOT NULL REFERENCES production_batches(id) ON DELETE RESTRICT,
  shipment_code TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  vehicle_no TEXT DEFAULT '',
  dispatch_temp_c NUMERIC(6,2),
  quantity NUMERIC(12,2) NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kg',
  dispatched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, shipment_code)
);

-- 5. HACCP Team, Plans, Hazard Analysis, CCP/OPRP
CREATE TABLE IF NOT EXISTS haccp_team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  position TEXT NOT NULL,
  haccp_role TEXT NOT NULL,
  qualification TEXT DEFAULT '',
  responsibilities TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS haccp_plan_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  flow_version_id UUID REFERENCES process_flow_versions(id) ON DELETE SET NULL,
  version_no INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'ARCHIVED')),
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, product_id, version_no)
);

CREATE TABLE IF NOT EXISTS hazard_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_version_id UUID NOT NULL REFERENCES haccp_plan_versions(id) ON DELETE CASCADE,
  stage_id UUID REFERENCES process_stages(id) ON DELETE SET NULL,
  stage_name TEXT NOT NULL,
  hazard_type TEXT NOT NULL CHECK (hazard_type IN ('BIOLOGICAL', 'CHEMICAL', 'PHYSICAL')),
  hazard_description TEXT NOT NULL,
  cause TEXT NOT NULL,
  likelihood INTEGER NOT NULL CHECK (likelihood BETWEEN 1 AND 5),
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
  risk_score INTEGER NOT NULL,
  existing_controls TEXT NOT NULL,
  additional_controls TEXT DEFAULT '',
  classification TEXT NOT NULL CHECK (classification IN ('CCP', 'OPRP', 'PRP', 'NONE')),
  decision_q1 TEXT DEFAULT '',
  decision_q2 TEXT DEFAULT '',
  decision_q3 TEXT DEFAULT '',
  decision_q4 TEXT DEFAULT '',
  justification TEXT NOT NULL,
  responsible_name TEXT DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS control_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_version_id UUID NOT NULL REFERENCES haccp_plan_versions(id) ON DELETE CASCADE,
  hazard_analysis_id UUID REFERENCES hazard_analyses(id) ON DELETE SET NULL,
  stage_id UUID REFERENCES process_stages(id) ON DELETE SET NULL,
  cp_code TEXT NOT NULL,
  cp_type TEXT NOT NULL CHECK (cp_type IN ('CCP', 'OPRP')),
  name TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('TEMPERATURE', 'PH', 'TIME', 'HUMIDITY', 'PRESSURE', 'FLOW', 'LEVEL', 'VISUAL')),
  unit TEXT NOT NULL,
  critical_min NUMERIC(10,3),
  critical_max NUMERIC(10,3),
  warning_min NUMERIC(10,3),
  warning_max NUMERIC(10,3),
  monitoring_method TEXT NOT NULL,
  monitoring_frequency_min INTEGER NOT NULL DEFAULT 60,
  responsible_role TEXT NOT NULL DEFAULT 'OPERATOR',
  preplanned_corrective_action TEXT NOT NULL,
  validation_evidence TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, plan_version_id, cp_code)
);

-- 6. IoT Devices & Readings
CREATE TABLE IF NOT EXISTS iot_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
  line_id UUID REFERENCES lines(id) ON DELETE SET NULL,
  equipment_id UUID REFERENCES equipment(id) ON DELETE SET NULL,
  control_point_id UUID REFERENCES control_points(id) ON DELETE SET NULL,
  device_code TEXT NOT NULL,
  name TEXT NOT NULL,
  device_type TEXT NOT NULL,
  model TEXT NOT NULL,
  serial_number TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('TEMPERATURE', 'PH', 'HUMIDITY', 'PRESSURE', 'FLOW', 'LEVEL')),
  unit TEXT NOT NULL,
  location_name TEXT NOT NULL,
  integration_mode TEXT NOT NULL DEFAULT 'DEMO_SIMULATOR' CHECK (integration_mode IN ('REAL', 'DEMO_SIMULATOR')),
  device_token_hash TEXT NOT NULL,
  heartbeat_timeout_sec INTEGER NOT NULL DEFAULT 180,
  installed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_calibrated_at TIMESTAMPTZ,
  next_calibration_due_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  last_value NUMERIC(12,3),
  comm_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (comm_status IN ('ONLINE', 'OFFLINE', 'UNKNOWN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, device_code)
);

CREATE TABLE IF NOT EXISTS iot_readings (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES iot_devices(id) ON DELETE CASCADE,
  control_point_id UUID REFERENCES control_points(id) ON DELETE SET NULL,
  plan_version_id UUID REFERENCES haccp_plan_versions(id) ON DELETE SET NULL,
  production_batch_id UUID REFERENCES production_batches(id) ON DELETE SET NULL,
  message_id TEXT NOT NULL,
  metric TEXT NOT NULL,
  value NUMERIC(12,3) NOT NULL,
  unit TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('NORMAL', 'WARNING', 'CRITICAL', 'NO_DATA')),
  measured_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_buffered_late BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (tenant_id, device_id, message_id)
);

-- 7. Monitoring Records, Deviations, Corrective Actions
CREATE TABLE IF NOT EXISTS monitoring_records (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
  line_id UUID REFERENCES lines(id) ON DELETE SET NULL,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  production_batch_id UUID REFERENCES production_batches(id) ON DELETE SET NULL,
  control_point_id UUID REFERENCES control_points(id) ON DELETE SET NULL,
  plan_version_id UUID REFERENCES haccp_plan_versions(id) ON DELETE SET NULL,
  device_id UUID REFERENCES iot_devices(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('MANUAL', 'IOT')),
  client_request_id TEXT,
  journal_type TEXT NOT NULL DEFAULT 'PASTEURIZATION' CHECK (journal_type IN (
    'RECEIVING', 'PASTEURIZATION', 'COOLING', 'FERMENTATION', 'PACKAGING', 'STORAGE', 'SANITATION'
  )),
  metric TEXT NOT NULL,
  value NUMERIC(12,3),
  unit TEXT NOT NULL,
  result_status TEXT NOT NULL CHECK (result_status IN ('NORMAL', 'WARNING', 'CRITICAL', 'NO_DATA')),
  measured_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT DEFAULT '',
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  amended_from_id BIGINT REFERENCES monitoring_records(id) ON DELETE RESTRICT,
  amendment_reason TEXT DEFAULT '',
  is_superseded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_monitoring_client_req
  ON monitoring_records (tenant_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS deviations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  control_point_id UUID REFERENCES control_points(id) ON DELETE SET NULL,
  monitoring_record_id BIGINT REFERENCES monitoring_records(id) ON DELETE SET NULL,
  iot_reading_id BIGINT REFERENCES iot_readings(id) ON DELETE SET NULL,
  device_id UUID REFERENCES iot_devices(id) ON DELETE SET NULL,
  production_batch_id UUID REFERENCES production_batches(id) ON DELETE SET NULL,
  severity TEXT NOT NULL CHECK (severity IN ('WARNING', 'CRITICAL')),
  source_type TEXT NOT NULL CHECK (source_type IN ('MANUAL', 'IOT', 'CALIBRATION', 'OFFLINE')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  metric TEXT DEFAULT '',
  observed_value NUMERIC(12,3),
  limit_text TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'PENDING_APPROVAL', 'CLOSED')),
  product_disposition TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (product_disposition IN (
    'PENDING_REVIEW', 'RELEASED_AFTER_EVAL', 'HOLD', 'REWORK', 'DISPOSED'
  )),
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS corrective_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  deviation_id UUID NOT NULL REFERENCES deviations(id) ON DELETE CASCADE,
  root_cause TEXT NOT NULL,
  product_impact TEXT NOT NULL,
  immediate_action TEXT NOT NULL,
  preventive_action TEXT DEFAULT '',
  responsible_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  verification_note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Documents, Lab Tests, Verifications, Notifications, Audit Logs, Backups
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  doc_code TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('SOP', 'INSTRUCTION', 'LAB_PROTOCOL', 'CERTIFICATE', 'CALIBRATION_CERT', 'OTHER')),
  current_version_no INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'ARCHIVED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, doc_code)
);

CREATE TABLE IF NOT EXISTS document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  change_note TEXT DEFAULT '',
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, document_id, version_no)
);

CREATE TABLE IF NOT EXISTS lab_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  raw_milk_batch_id UUID REFERENCES raw_milk_batches(id) ON DELETE SET NULL,
  production_batch_id UUID REFERENCES production_batches(id) ON DELETE SET NULL,
  sample_code TEXT NOT NULL,
  test_type TEXT NOT NULL,
  result_value TEXT NOT NULL,
  unit TEXT DEFAULT '',
  passed BOOLEAN NOT NULL DEFAULT TRUE,
  protocol_doc_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  tested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  tested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, sample_code)
);

CREATE TABLE IF NOT EXISTS verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_version_id UUID REFERENCES haccp_plan_versions(id) ON DELETE SET NULL,
  audit_type TEXT NOT NULL CHECK (audit_type IN ('INTERNAL_AUDIT', 'CALIBRATION_CHECK', 'RECORD_REVIEW', 'MICRO_VERIFICATION')),
  title TEXT NOT NULL,
  scheduled_date DATE NOT NULL,
  completed_date DATE,
  findings TEXT DEFAULT '',
  evidence_note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED')),
  auditor_name TEXT NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  target_role TEXT,
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT DEFAULT '',
  entity_id TEXT DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT 'System',
  actor_role TEXT NOT NULL DEFAULT 'SYSTEM',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT DEFAULT '',
  ip_address TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS backup_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type TEXT NOT NULL DEFAULT 'FULL_SNAPSHOT',
  file_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'VERIFIED_RESTORE')),
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Query-driven Composite & Cursor Pagination Indexes
CREATE INDEX IF NOT EXISTS idx_memberships_user_tenant ON tenant_memberships (user_id, tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions (token_hash) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_products_tenant_active ON products (tenant_id, is_active, category);
CREATE INDEX IF NOT EXISTS idx_prod_batches_tenant_started ON production_batches (tenant_id, started_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_hazard_plan ON hazard_analyses (tenant_id, plan_version_id, classification);
CREATE INDEX IF NOT EXISTS idx_cp_plan_active ON control_points (tenant_id, plan_version_id, is_active);

-- Crucial IoT & Monitoring Indexes (for EXPLAIN ANALYZE verification)
CREATE INDEX IF NOT EXISTS idx_iot_readings_tenant_dev_time ON iot_readings (tenant_id, device_id, measured_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_iot_readings_tenant_status_time ON iot_readings (tenant_id, status, measured_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitoring_tenant_time ON monitoring_records (tenant_id, measured_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_monitoring_tenant_journal_time ON monitoring_records (tenant_id, journal_type, measured_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_deviations_tenant_status_time ON deviations (tenant_id, status, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant_unread ON notifications (tenant_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_time ON audit_logs (tenant_id, created_at DESC, id DESC);
