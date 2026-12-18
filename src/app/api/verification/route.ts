import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'verification:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery(
    `SELECT v.id, v.audit_type, v.title, v.scheduled_date, v.completed_date,
            v.findings, v.evidence_note, v.status, v.auditor_name, v.created_at,
            hp.title AS plan_title
     FROM verifications v
     LEFT JOIN haccp_plan_versions hp ON hp.id = v.plan_version_id
     WHERE v.tenant_id = $1
     ORDER BY v.scheduled_date DESC
     LIMIT 150`,
    [auth.tenantId]
  );

  return NextResponse.json({ verifications: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'verification:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    planVersionId?: string | null;
    auditType?: 'INTERNAL_AUDIT' | 'CALIBRATION_CHECK' | 'RECORD_REVIEW' | 'MICRO_VERIFICATION';
    title?: string;
    scheduledDate?: string;
    findings?: string;
    evidenceNote?: string;
    auditorName?: string;
  };

  if (!body.auditType || !body.title?.trim() || !body.scheduledDate) {
    return NextResponse.json({ error: 'Tekshiruv turi, nomi va sanasi majburiy' }, { status: 400 });
  }

  const r = await dbQuery<{ id: string }>(
    `INSERT INTO verifications (
       tenant_id, plan_version_id, audit_type, title, scheduled_date, findings, evidence_note, auditor_name, created_by
     ) VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9) RETURNING id`,
    [
      auth.tenantId,
      body.planVersionId || null,
      body.auditType,
      body.title.trim(),
      body.scheduledDate,
      body.findings || '',
      body.evidenceNote || '',
      body.auditorName || auth.fullName,
      auth.userId,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'VERIFICATION_CREATED',
    entityType: 'verification',
    entityId: r.rows[0].id,
    newValue: { title: body.title, auditType: body.auditType },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
}

export async function PATCH(req: Request) {
  const check = await requireApiAuth(req, 'verification:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    id?: string;
    status?: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED';
    findings?: string;
    evidenceNote?: string;
  };

  if (!body.id || !body.status) {
    return NextResponse.json({ error: 'id va status majburiy' }, { status: 400 });
  }

  await dbQuery(
    `UPDATE verifications
     SET status = $1,
         findings = COALESCE($2, findings),
         evidence_note = COALESCE($3, evidence_note),
         completed_date = CASE WHEN $1 = 'COMPLETED' THEN CURRENT_DATE ELSE completed_date END
     WHERE id = $4 AND tenant_id = $5`,
    [body.status, body.findings ?? null, body.evidenceNote ?? null, body.id, auth.tenantId]
  );

  return NextResponse.json({ ok: true });
}
