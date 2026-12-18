-- Platform owner (SUPER_ADMIN) independence from company memberships
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE sessions
  ALTER COLUMN active_tenant_id DROP NOT NULL;

UPDATE users
SET is_platform_admin = TRUE,
    is_active = TRUE
WHERE LOWER(login) IN ('platform_admin', 'superadmin_dev')
   OR LOWER(email) = 'platform@haccp.uz'
   OR id IN (
     SELECT user_id
     FROM tenant_memberships
     WHERE role IN ('SUPER_ADMIN', 'PLATFORM_ADMIN')
   );

-- Heal any SUPER_ADMIN / PLATFORM_ADMIN membership row that may have been blocked accidentally
UPDATE tenant_memberships
SET status = 'ACTIVE'
WHERE role IN ('SUPER_ADMIN', 'PLATFORM_ADMIN');
