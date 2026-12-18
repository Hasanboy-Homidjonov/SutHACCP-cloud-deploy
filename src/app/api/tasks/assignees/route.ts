import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN') {
    const tenantsRes = await dbQuery<{ id: string; name: string; email: string }>(
      `SELECT id, name, email FROM tenants WHERE status = 'ACTIVE' ORDER BY name ASC`
    );
    return NextResponse.json({ assignees: [], tenants: tenantsRes.rows });
  }

  if (
    !['COMPANY_ADMIN', 'DIRECTOR', 'HACCP_MANAGER'].includes(auth.role)
  ) {
    return NextResponse.json({ error: 'Ruxsat yo‘q' }, { status: 403 });
  }

  const res = await dbQuery<{
    id: string;
    full_name: string;
    email: string;
    role: string;
    position_title: string;
  }>(
    `SELECT u.id, u.full_name, u.email, m.role, COALESCE(u.position_title, '') AS position_title
     FROM tenant_memberships m
     JOIN users u ON u.id = m.user_id
     WHERE m.tenant_id = $1
       AND m.status = 'ACTIVE'
       AND u.is_active = TRUE
     ORDER BY u.full_name ASC`,
    [auth.tenantId]
  );

  return NextResponse.json({ assignees: res.rows, tenants: [] });
}
