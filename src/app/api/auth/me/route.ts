import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/modules/auth/session';
import {
  getDashboardPathForRole,
  getPermissionsForRole,
  ROLE_LABELS_UZ,
} from '@/modules/auth/rbac';

export async function GET(req: Request) {
  const check = await requireApiAuth(req);
  if (!check.ok) return check.response;
  const { auth } = check;
  return NextResponse.json({
    user: {
      id: auth.userId,
      email: auth.email,
      login: auth.login,
      fullName: auth.fullName,
      role: auth.role,
      roleLabel: ROLE_LABELS_UZ[auth.role],
      dashboardPath: getDashboardPathForRole(auth.role),
      tenantId: auth.tenantId,
      tenantName: auth.tenantName,
      tenantTimezone: auth.tenantTimezone,
      assignedLineIds: auth.assignedLineIds,
      assignedStage: auth.assignedStage,
      auditStartsAt: auth.auditStartsAt,
      accessExpiresAt: auth.accessExpiresAt,
      auditScope: auth.auditScope,
      permissions: getPermissionsForRole(auth.role),
    },
  });
}
