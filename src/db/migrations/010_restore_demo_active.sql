-- Ensure core demo users are restored to ACTIVE status in case admin1 accidentally blocked self in /settings
UPDATE tenant_memberships
SET status = 'ACTIVE'
WHERE user_id IN (
  SELECT id
  FROM users
  WHERE login IN (
    'admin1',
    'platform_admin',
    'haccp1',
    'operator1',
    'lab1',
    'auditor1',
    'rahbar1',
    'haccp2',
    'operator2'
  )
);
