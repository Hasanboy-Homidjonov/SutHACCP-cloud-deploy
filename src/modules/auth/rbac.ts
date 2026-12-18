export const roles = [
  'SUPER_ADMIN',
  'COMPANY_ADMIN',
  'DIRECTOR',
  'HACCP_MANAGER',
  'LAB_STAFF',
  'OPERATOR',
  'AUDITOR',
] as const;

export type Role = (typeof roles)[number];

export const permissions = [
  // Common cabinet
  'dashboard.view',
  'notifications.view',

  // SUPER_ADMIN (Platform level)
  'platform.manage',
  'platform.tenants.manage',
  'platform.admins.manage',
  'platform.plans.manage',
  'platform.monitoring.view',
  'platform.settings.manage',

  // COMPANY_ADMIN (Company infrastructure, HR, devices, security)
  'company.manage',
  'lines.manage',
  'devices.manage',
  'integrations.manage',
  'users.view',
  'users.create',
  'users.update',
  'users.block',
  'roles.manage',
  'backups.manage',

  // Production & Products
  'production.view',
  'production.manage',

  // HACCP Plans, Team, Hazards, CCP/OPRP, Limits
  'haccp.view',
  'haccp.create',
  'haccp.update',
  'ccp.manage',

  // Monitoring & IoT
  'monitoring.view',
  'monitoring.create',
  'monitoring.correct',
  'monitoring.amend_request',
  'iot.view',

  // Deviations & CAPA
  'deviations.view',
  'deviations.report',
  'deviations.manage',
  'deviations.close',

  // Laboratory
  'laboratory.view',
  'laboratory.create',
  'laboratory.update',
  'laboratory.approve',

  // Tasks (Operator & Lab)
  'tasks.view',
  'tasks.assign',
  'tasks.complete',

  // Documents, Verification, Audit & Reports
  'documents.view',
  'documents.create',
  'documents.approve',
  'verification.view',
  'verification.manage',
  'audit.view',
  'audit.evidence.view',
  'reports.view',
  'reports.export',
] as const;

export type Permission = (typeof permissions)[number];

/**
 * Legacy permission aliases preserved only so existing API routes map cleanly
 * onto the canonical permission matrix without expanding authority.
 */
export type LegacyPermission =
  | 'platform:manage'
  | 'tenant:manage'
  | 'users:manage'
  | 'dashboard:read'
  | 'guide:read'
  | 'guide:write'
  | 'production:read'
  | 'production:write'
  | 'batches:read'
  | 'batches:write'
  | 'haccp:read'
  | 'haccp:write'
  | 'haccp:approve'
  | 'haccp:cp_list_for_entry'
  | 'monitoring:read'
  | 'monitoring:manual_write'
  | 'monitoring:amend'
  | 'monitoring:approve'
  | 'iot:read'
  | 'iot:manage'
  | 'deviations:read'
  | 'deviations:write'
  | 'deviations:close'
  | 'documents:read'
  | 'documents:write'
  | 'documents:approve'
  | 'lab:read'
  | 'lab:write'
  | 'verification:read'
  | 'verification:write'
  | 'reports:read'
  | 'reports:export'
  | 'audit:read'
  | 'backups:manage';

export type AnyPermission = Permission | LegacyPermission;

const LEGACY_PERMISSION_MAP: Record<LegacyPermission, Permission> = {
  'platform:manage': 'platform.manage',
  'tenant:manage': 'company.manage',
  'users:manage': 'users.view',
  'dashboard:read': 'dashboard.view',
  'guide:read': 'haccp.view',
  'guide:write': 'haccp.create',
  'production:read': 'production.view',
  'production:write': 'production.manage',
  'batches:read': 'production.view',
  'batches:write': 'production.manage',
  'haccp:read': 'haccp.view',
  'haccp:write': 'haccp.create',
  'haccp:approve': 'documents.approve',
  'haccp:cp_list_for_entry': 'monitoring.view',
  'monitoring:read': 'monitoring.view',
  'monitoring:manual_write': 'monitoring.create',
  'monitoring:amend': 'monitoring.correct',
  'monitoring:approve': 'documents.approve',
  'iot:read': 'iot.view',
  'iot:manage': 'devices.manage',
  'deviations:read': 'deviations.view',
  'deviations:write': 'deviations.report',
  'deviations:close': 'deviations.close',
  'documents:read': 'documents.view',
  'documents:write': 'documents.create',
  'documents:approve': 'documents.approve',
  'lab:read': 'laboratory.view',
  'lab:write': 'laboratory.create',
  'verification:read': 'verification.view',
  'verification:write': 'verification.manage',
  'reports:read': 'reports.view',
  'reports:export': 'reports.export',
  'audit:read': 'audit.view',
  'backups:manage': 'backups.manage',
};

export const ROLE_LABELS_UZ: Record<Role, string> = {
  SUPER_ADMIN: 'Platforma administratori',
  COMPANY_ADMIN: 'Korxona administratori',
  DIRECTOR: 'Korxona rahbari',
  HACCP_MANAGER: 'HACCP menejeri',
  LAB_STAFF: 'Laboratoriya xodimi',
  OPERATOR: 'Operator',
  AUDITOR: 'Auditor / tekshiruvchi',
};

export const ROLE_DASHBOARD_PATHS: Record<Role, string> = {
  SUPER_ADMIN: '/platform/dashboard',
  COMPANY_ADMIN: '/company/dashboard',
  DIRECTOR: '/director/dashboard',
  HACCP_MANAGER: '/haccp/dashboard',
  LAB_STAFF: '/laboratory/dashboard',
  OPERATOR: '/operator/dashboard',
  AUDITOR: '/auditor/dashboard',
};

export const rolePermissions: Record<Role, Permission[]> = {
  // 1. SUPER_ADMIN: platform technical/admin management ONLY; zero tenant HACCP/production access
  SUPER_ADMIN: [
    'dashboard.view',
    'notifications.view',
    'platform.manage',
    'platform.tenants.manage',
    'platform.admins.manage',
    'platform.plans.manage',
    'platform.monitoring.view',
    'platform.settings.manage',
    'audit.view',
  ],

  // 2. COMPANY_ADMIN: company HR, lines, IoT devices, integrations, security, tasks/alerts; zero HACCP/lab/operator monitoring writes
  COMPANY_ADMIN: [
    'dashboard.view',
    'notifications.view',
    'company.manage',
    'lines.manage',
    'devices.manage',
    'iot.view',
    'integrations.manage',
    'users.view',
    'users.create',
    'users.update',
    'users.block',
    'roles.manage',
    'backups.manage',
    'tasks.view',
    'tasks.assign',
    'tasks.complete',
    'audit.view',
  ],

  // 3. DIRECTOR: executive monitoring, approvals, reports, tasks/alerts assignment; zero admin/user/device/direct monitoring writes
  DIRECTOR: [
    'dashboard.view',
    'notifications.view',
    'production.view',
    'haccp.view',
    'monitoring.view',
    'iot.view',
    'laboratory.view',
    'deviations.view',
    'deviations.close',
    'tasks.view',
    'tasks.assign',
    'tasks.complete',
    'verification.view',
    'documents.view',
    'documents.approve',
    'reports.view',
    'reports.export',
    'audit.view',
  ],

  // 4. HACCP_MANAGER: food safety, hazards, CCP/OPRP, limits, CAPA, verification, tasks; zero user/role/device config
  HACCP_MANAGER: [
    'dashboard.view',
    'notifications.view',
    'production.view',
    'production.manage',
    'haccp.view',
    'haccp.create',
    'haccp.update',
    'ccp.manage',
    'monitoring.view',
    'monitoring.correct',
    'iot.view',
    'deviations.view',
    'deviations.report',
    'deviations.manage',
    'tasks.view',
    'tasks.assign',
    'tasks.complete',
    'verification.view',
    'verification.manage',
    'laboratory.view',
    'documents.view',
    'documents.create',
    'documents.approve',
    'reports.view',
    'reports.export',
    'audit.view',
  ],

  // 5. LAB_STAFF: samples, lab tests, protocols, lab reports; zero HR/HACCP CCP/IoT/operator admin
  LAB_STAFF: [
    'dashboard.view',
    'notifications.view',
    'laboratory.view',
    'laboratory.create',
    'laboratory.update',
    'laboratory.approve',
    'documents.view',
    'documents.create',
    'tasks.view',
    'tasks.complete',
    'reports.view',
  ],

  // 6. OPERATOR: assigned line/stage only, measurement entry, tasks, report deviation; zero admin/HACCP/lab/exports
  OPERATOR: [
    'dashboard.view',
    'notifications.view',
    'monitoring.view',
    'monitoring.create',
    'monitoring.amend_request',
    'deviations.report',
    'tasks.view',
    'tasks.complete',
  ],

  // 7. AUDITOR: strict READ-ONLY within audit window & scope; ZERO create/edit/delete/approve/upload/export
  AUDITOR: [
    'dashboard.view',
    'notifications.view',
    'documents.view',
    'haccp.view',
    'monitoring.view',
    'laboratory.view',
    'deviations.view',
    'verification.view',
    'audit.view',
    'audit.evidence.view',
  ],
};

export function normalizeRole(raw: string | undefined | null): Role {
  const s = (raw || '').toUpperCase().trim();
  if (s === 'PLATFORM_ADMIN' || s === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (s === 'TENANT_ADMIN' || s === 'COMPANY_ADMIN') return 'COMPANY_ADMIN';
  if (s === 'TECHNOLOGIST' || s === 'HACCP_MANAGER') return 'HACCP_MANAGER';
  if (s === 'DIRECTOR') return 'DIRECTOR';
  if (s === 'LAB_STAFF') return 'LAB_STAFF';
  if (s === 'OPERATOR') return 'OPERATOR';
  if (s === 'AUDITOR') return 'AUDITOR';
  return 'OPERATOR';
}

export function normalizePermission(p: AnyPermission): Permission {
  if (p in LEGACY_PERMISSION_MAP) {
    return LEGACY_PERMISSION_MAP[p as LegacyPermission];
  }
  return p as Permission;
}

export function hasPermission(role: Role, permission: AnyPermission): boolean {
  const canonicalRole = normalizeRole(role);
  const canonicalPerm = normalizePermission(permission);
  return rolePermissions[canonicalRole]?.includes(canonicalPerm) ?? false;
}

export function hasAnyPermission(role: Role, required: AnyPermission[]): boolean {
  return required.some((p) => hasPermission(role, p));
}

export function getPermissionsForRole(role: Role): Permission[] {
  const canonicalRole = normalizeRole(role);
  return rolePermissions[canonicalRole] ?? [];
}

export function getDashboardPathForRole(role: Role | string): string {
  const canonical = normalizeRole(role);
  return ROLE_DASHBOARD_PATHS[canonical] ?? '/operator/dashboard';
}
