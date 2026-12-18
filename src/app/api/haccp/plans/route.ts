import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'haccp:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery(
    `SELECT hp.id, hp.product_id, p.name AS product_name, hp.flow_version_id,
            hp.version_no, hp.title, hp.status, hp.notes, hp.approved_at, hp.created_at,
            u.full_name AS approved_by_name
     FROM haccp_plan_versions hp
     JOIN products p ON p.id = hp.product_id
     LEFT JOIN users u ON u.id = hp.approved_by
     WHERE hp.tenant_id = $1
     ORDER BY hp.created_at DESC
     LIMIT 100`,
    [auth.tenantId]
  );

  return NextResponse.json({ plans: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'haccp:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    productId?: string;
    flowVersionId?: string | null;
    title?: string;
    notes?: string;
  };

  if (!body.productId || !body.title?.trim()) {
    return NextResponse.json({ error: 'Mahsulot va reja nomi majburiy' }, { status: 400 });
  }

  const prodCheck = await dbQuery<{ id: string }>(
    `SELECT id FROM products WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [body.productId, auth.tenantId]
  );
  if (!prodCheck.rows[0]) {
    return NextResponse.json({ error: 'Mahsulot ushbu korxonada topilmadi' }, { status: 404 });
  }
  if (body.flowVersionId) {
    const flowCheck = await dbQuery<{ id: string }>(
      `SELECT id FROM process_flow_versions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.flowVersionId, auth.tenantId]
    );
    if (!flowCheck.rows[0]) {
      return NextResponse.json({ error: 'Texnologik sxema ushbu korxonada topilmadi' }, { status: 404 });
    }
  }

  const vRes = await dbQuery<{ next_v: number }>(
    `SELECT COALESCE(MAX(version_no), 0)::int + 1 AS next_v
     FROM haccp_plan_versions WHERE tenant_id = $1 AND product_id = $2`,
    [auth.tenantId, body.productId]
  );

  const r = await dbQuery<{ id: string }>(
    `INSERT INTO haccp_plan_versions (tenant_id, product_id, flow_version_id, version_no, title, status, notes, created_by)
     VALUES ($1, $2, $3, $4, $5, 'DRAFT', $6, $7) RETURNING id`,
    [
      auth.tenantId,
      body.productId,
      body.flowVersionId || null,
      vRes.rows[0].next_v,
      body.title.trim(),
      body.notes || '',
      auth.userId,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'HACCP_PLAN_CREATED',
    entityType: 'haccp_plan_version',
    entityId: r.rows[0].id,
    newValue: { title: body.title, versionNo: vRes.rows[0].next_v },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
}
