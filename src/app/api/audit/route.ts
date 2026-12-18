import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'audit.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Platforma administratori korxona ichki audit jurnallarini ko‘rmaydi' },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 40), 1), 100);
  const cursorId = url.searchParams.get('cursorId');
  const search = (url.searchParams.get('q') || '').trim();

  const params: unknown[] = [auth.tenantId];
  let filterSql = '';
  let idx = 2;
  if (cursorId) {
    filterSql += ` AND a.id < $${idx++}::bigint`;
    params.push(cursorId);
  }
  if (search) {
    filterSql += ` AND (a.actor_name ILIKE $${idx} OR a.action ILIKE $${idx} OR a.entity_type ILIKE $${idx} OR COALESCE(a.reason, '') ILIKE $${idx})`;
    params.push(`%${search}%`);
    idx++;
  }
  params.push(limit + 1);

  const res = await dbQuery<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    entity_type: string;
    entity_id: string;
    previous_value: unknown;
    new_value: unknown;
    reason: string;
    ip_address: string;
    created_at: string;
  }>(
    `SELECT a.id::text, a.actor_name, a.actor_role, a.action, a.entity_type, a.entity_id,
            a.previous_value, a.new_value, a.reason, a.ip_address, a.created_at
     FROM audit_logs a
     WHERE a.tenant_id = $1 ${filterSql}
     ORDER BY a.id DESC
     LIMIT $${idx}`,
    params
  );

  const hasMore = res.rows.length > limit;
  const items = hasMore ? res.rows.slice(0, limit) : res.rows;
  const last = items[items.length - 1];

  return NextResponse.json({
    items,
    nextCursor: hasMore && last ? last.id : null,
  });
}
