import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'platform:manage');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  const body = (await req.json()) as { status?: 'ACTIVE' | 'BLOCKED' | 'PENDING' };
  if (!body.status || !['ACTIVE', 'BLOCKED', 'PENDING'].includes(body.status)) {
    return NextResponse.json({ error: 'Noto‘g‘ri korxona holati' }, { status: 400 });
  }

  const prev = await dbQuery<{ status: string }>('SELECT status FROM tenants WHERE id = $1 LIMIT 1', [id]);
  if (!prev.rows[0]) {
    return NextResponse.json({ error: 'Korxona topilmadi' }, { status: 404 });
  }

  await dbQuery(`UPDATE tenants SET status = $1, updated_at = NOW() WHERE id = $2`, [body.status, id]);
  await writeAuditLog({
    tenantId: id,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'TENANT_STATUS_CHANGED',
    entityType: 'tenant',
    entityId: id,
    previousValue: { status: prev.rows[0].status },
    newValue: { status: body.status },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
