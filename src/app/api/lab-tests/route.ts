import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'lab:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery(
    `SELECT l.id, l.sample_code, l.test_type, l.result_value, l.unit, l.passed, l.tested_at,
            rb.batch_code AS raw_batch_code, pb.batch_code AS prod_batch_code,
            u.full_name AS tested_by_name
     FROM lab_tests l
     LEFT JOIN raw_milk_batches rb ON rb.id = l.raw_milk_batch_id
     LEFT JOIN production_batches pb ON pb.id = l.production_batch_id
     LEFT JOIN users u ON u.id = l.tested_by
     WHERE l.tenant_id = $1
     ORDER BY l.tested_at DESC
     LIMIT 150`,
    [auth.tenantId]
  );

  return NextResponse.json({ labTests: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'lab:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    sampleCode?: string;
    testType?: string;
    resultValue?: string;
    unit?: string;
    passed?: boolean;
    rawMilkBatchId?: string | null;
    productionBatchId?: string | null;
  };

  if (!body.sampleCode?.trim() || !body.testType?.trim() || !body.resultValue?.trim()) {
    return NextResponse.json({ error: 'Namuna kodi, tahlil turi va natija majburiy' }, { status: 400 });
  }
  if (body.rawMilkBatchId) {
    const rb = await dbQuery<{ id: string }>(
      `SELECT id FROM raw_milk_batches WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.rawMilkBatchId, auth.tenantId]
    );
    if (!rb.rows[0]) return NextResponse.json({ error: 'Xom sut partiyasi korxonada topilmadi' }, { status: 404 });
  }
  if (body.productionBatchId) {
    const pb = await dbQuery<{ id: string }>(
      `SELECT id FROM production_batches WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.productionBatchId, auth.tenantId]
    );
    if (!pb.rows[0]) return NextResponse.json({ error: 'Ishlab chiqarish partiyasi korxonada topilmadi' }, { status: 404 });
  }

  const r = await dbQuery<{ id: string }>(
    `INSERT INTO lab_tests (
       tenant_id, raw_milk_batch_id, production_batch_id, sample_code, test_type, result_value, unit, passed, tested_by
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      auth.tenantId,
      body.rawMilkBatchId || null,
      body.productionBatchId || null,
      body.sampleCode.trim().toUpperCase(),
      body.testType.trim(),
      body.resultValue.trim(),
      body.unit || '',
      body.passed ?? true,
      auth.userId,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'LAB_TEST_RECORDED',
    entityType: 'lab_test',
    entityId: r.rows[0].id,
    newValue: { sampleCode: body.sampleCode, passed: body.passed ?? true },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
}
