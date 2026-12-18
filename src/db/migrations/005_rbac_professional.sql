-- Safe RBAC & Multi-Role Upgrade Migration (preserves all existing tenant/user data)

-- 1. Expand and migrate tenant_memberships roles safely
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'tenant_memberships'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE tenant_memberships DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

UPDATE tenant_memberships SET role = 'SUPER_ADMIN' WHERE role = 'PLATFORM_ADMIN';
UPDATE tenant_memberships SET role = 'COMPANY_ADMIN' WHERE role = 'TENANT_ADMIN';
UPDATE tenant_memberships SET role = 'HACCP_MANAGER' WHERE role = 'TECHNOLOGIST';

ALTER TABLE tenant_memberships
  ADD CONSTRAINT tenant_memberships_role_check CHECK (
    role IN (
      'SUPER_ADMIN',
      'COMPANY_ADMIN',
      'DIRECTOR',
      'HACCP_MANAGER',
      'LAB_STAFF',
      'OPERATOR',
      'AUDITOR'
    )
  );

ALTER TABLE tenant_memberships
  ADD COLUMN IF NOT EXISTS audit_starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS audit_scope TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_stage TEXT NOT NULL DEFAULT '';

-- 2. Database-backed RBAC catalog (roles, permissions, role_permissions)
CREATE TABLE IF NOT EXISTS rbac_roles (
  code TEXT PRIMARY KEY,
  label_uz TEXT NOT NULL,
  description_uz TEXT NOT NULL DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rbac_permissions (
  code TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  description_uz TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rbac_role_permissions (
  role_code TEXT NOT NULL REFERENCES rbac_roles(code) ON DELETE CASCADE,
  permission_code TEXT NOT NULL REFERENCES rbac_permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

INSERT INTO rbac_roles (code, label_uz, description_uz, is_system) VALUES
  ('SUPER_ADMIN', 'Platforma administratori', 'Platforma texnik boshqaruvi, korxonalar, tariflar va obunalar', TRUE),
  ('COMPANY_ADMIN', 'Korxona administratori', 'Korxona xodimlari, rollar, liniyalar, IoT qurilmalar va xavfsizlik', TRUE),
  ('DIRECTOR', 'Korxona rahbari', 'Umumiy ko‘rsatkichlar, hisobotlar, hujjat tasdiqlash va yakuniy qarorlar', TRUE),
  ('HACCP_MANAGER', 'HACCP menejeri', 'Xavf tahlili, CCP/OPRP, kritik limitlar, tuzatuvchi harakatlar va verifikatsiya', TRUE),
  ('LAB_STAFF', 'Laboratoriya xodimi', 'Namuna olish, laboratoriya tahlillari va sinov protokollari', TRUE),
  ('OPERATOR', 'Operator', 'Biriktirilgan liniya bo‘yicha o‘lchov kiritish va vazifalarni bajarish', TRUE),
  ('AUDITOR', 'Auditor / tekshiruvchi', 'Faqat o‘qish rejimida belgilangan muddat ichida audit dalillarini tekshirish', TRUE)
ON CONFLICT (code) DO UPDATE SET
  label_uz = EXCLUDED.label_uz,
  description_uz = EXCLUDED.description_uz;

-- 3. Platform Tariff Plans & Tenant Subscriptions (for SUPER_ADMIN)
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_monthly_uzs INTEGER NOT NULL DEFAULT 0,
  max_users INTEGER NOT NULL DEFAULT 25,
  max_devices INTEGER NOT NULL DEFAULT 15,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELLED')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_subscriptions_tenant
  ON tenant_subscriptions (tenant_id, status);

INSERT INTO subscription_plans (code, name, price_monthly_uzs, max_users, max_devices) VALUES
  ('START', 'Kichik sut sexi (Start)', 950000, 15, 10),
  ('PRO', 'O‘rta sut zavodi (Pro)', 2400000, 60, 40),
  ('ENTERPRISE', 'Yirik agrosanoat (Enterprise)', 4900000, 250, 200)
ON CONFLICT (code) DO NOTHING;

INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, ends_at)
SELECT t.id, p.id, 'ACTIVE', NOW() + INTERVAL '365 days'
FROM tenants t
CROSS JOIN LATERAL (SELECT id FROM subscription_plans WHERE code = 'PRO' LIMIT 1) p
WHERE NOT EXISTS (SELECT 1 FROM tenant_subscriptions ts WHERE ts.tenant_id = t.id);

-- 4. Operator / Lab Assigned Tasks
CREATE TABLE IF NOT EXISTS operator_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  line_id UUID REFERENCES lines(id) ON DELETE SET NULL,
  stage_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'MONITORING' CHECK (task_type IN ('MONITORING', 'SANITATION', 'LAB_SAMPLE')),
  control_point_id UUID REFERENCES control_points(id) ON DELETE SET NULL,
  assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  due_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '2 hours',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'OVERDUE')),
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  completion_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operator_tasks_tenant_status
  ON operator_tasks (tenant_id, status, due_at);

INSERT INTO operator_tasks (tenant_id, line_id, stage_name, title, task_type, due_at, status)
SELECT l.tenant_id, l.id, 'Pasterizatsiya', 'L1-SUT pasterizator haroratini o‘lchash (har 30 min)', 'MONITORING', NOW() + INTERVAL '1 hour', 'PENDING'
FROM lines l
WHERE l.code = 'L1-SUT'
  AND NOT EXISTS (SELECT 1 FROM operator_tasks ot WHERE ot.tenant_id = l.tenant_id);
