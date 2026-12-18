import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'haccp:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const url = new URL(req.url);
  const planId = url.searchParams.get('planId');

  const res = await dbQuery(
    `SELECT ha.id, ha.plan_version_id, hp.title AS plan_title, hp.version_no, hp.status AS plan_status,
            ha.stage_name, ha.hazard_type, ha.hazard_description, ha.cause,
            ha.likelihood, ha.severity, ha.risk_score, ha.existing_controls, ha.additional_controls,
            ha.classification, ha.decision_q1, ha.decision_q2, ha.decision_q3, ha.decision_q4,
            ha.justification, ha.responsible_name, ha.created_at
     FROM hazard_analyses ha
     JOIN haccp_plan_versions hp ON hp.id = ha.plan_version_id
     WHERE ha.tenant_id = $1
       AND ($2::uuid IS NULL OR ha.plan_version_id = $2::uuid)
     ORDER BY ha.created_at DESC
     LIMIT 200`,
    [auth.tenantId, planId || null]
  );

  return NextResponse.json({ hazards: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'haccp:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      planVersionId?: string;
      stageName?: string;
      hazardType?: 'BIOLOGICAL' | 'CHEMICAL' | 'PHYSICAL';
      hazardDescription?: string;
      cause?: string;
      likelihood?: number;
      severity?: number;
      existingControls?: string;
      additionalControls?: string;
      classification?: 'CCP' | 'OPRP' | 'PRP' | 'NONE';
      decisionQ1?: string;
      decisionQ2?: string;
      decisionQ3?: string;
      decisionQ4?: string;
      justification?: string;
      responsibleName?: string;
    };

    if (
      !body.planVersionId ||
      !body.stageName?.trim() ||
      !body.hazardType ||
      !body.hazardDescription?.trim() ||
      !body.cause?.trim() ||
      !body.existingControls?.trim() ||
      !body.classification ||
      !body.justification?.trim()
    ) {
      return NextResponse.json(
        { error: 'Xavf tahlili uchun barcha majburiy maydonlar va ilmiy asoslantirish kiritilishi shart' },
        { status: 400 }
      );
    }

    const planCheck = await dbQuery<{ id: string; version_no: number }>(
      `SELECT id, version_no FROM haccp_plan_versions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.planVersionId, auth.tenantId]
    );
    if (!planCheck.rows[0]) {
      return NextResponse.json({ error: 'HACCP reja versiyasi topilmadi' }, { status: 404 });
    }

    const likelihood = Math.min(Math.max(Number(body.likelihood || 3), 1), 5);
    const severity = Math.min(Math.max(Number(body.severity || 3), 1), 5);
    const riskScore = likelihood * severity;

    const r = await dbQuery<{ id: string }>(
      `INSERT INTO hazard_analyses (
         tenant_id, plan_version_id, stage_name, hazard_type, hazard_description, cause,
         likelihood, severity, risk_score, existing_controls, additional_controls,
         classification, decision_q1, decision_q2, decision_q3, decision_q4,
         justification, responsible_name, created_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16,
         $17, $18, $19
       ) RETURNING id`,
      [
        auth.tenantId,
        body.planVersionId,
        body.stageName.trim(),
        body.hazardType,
        body.hazardDescription.trim(),
        body.cause.trim(),
        likelihood,
        severity,
        riskScore,
        body.existingControls.trim(),
        body.additionalControls || '',
        body.classification,
        body.decisionQ1 || '',
        body.decisionQ2 || '',
        body.decisionQ3 || '',
        body.decisionQ4 || '',
        body.justification.trim(),
        body.responsibleName || auth.fullName,
        auth.userId,
      ]
    );

    await writeAuditLog({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      action: 'HAZARD_ANALYSIS_CREATED',
      entityType: 'hazard_analysis',
      entityId: r.rows[0].id,
      newValue: {
        stageName: body.stageName,
        hazardType: body.hazardType,
        classification: body.classification,
        riskScore,
        planVersionNo: planCheck.rows[0].version_no,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, id: r.rows[0].id, riskScore }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Xavf tahlilini saqlashda xatolik' },
      { status: 400 }
    );
  }
}
