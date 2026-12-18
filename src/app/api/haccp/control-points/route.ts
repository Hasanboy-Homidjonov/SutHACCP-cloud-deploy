import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';
import { getOrSetCache, invalidateCachePrefix } from '@/lib/ttlCache';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'haccp:cp_list_for_entry');
  if (!check.ok) return check.response;
  const { auth } = check;

  const rows = await getOrSetCache(`cp:list:${auth.tenantId}`, 15_000, async () => {
    const res = await dbQuery(
      `SELECT cp.id, cp.plan_version_id, hp.title AS plan_title, hp.version_no, hp.status AS plan_status,
              cp.cp_code, cp.cp_type, cp.name, cp.metric, cp.unit,
              cp.critical_min::float8, cp.critical_max::float8,
              cp.warning_min::float8, cp.warning_max::float8,
              cp.monitoring_method, cp.monitoring_frequency_min, cp.responsible_role,
              cp.preplanned_corrective_action, cp.validation_evidence, cp.is_active, cp.created_at
       FROM control_points cp
       JOIN haccp_plan_versions hp ON hp.id = cp.plan_version_id
       WHERE cp.tenant_id = $1
       ORDER BY cp.cp_code ASC`,
      [auth.tenantId]
    );
    return res.rows;
  });

  return NextResponse.json({ controlPoints: rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'haccp:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      planVersionId?: string;
      hazardAnalysisId?: string | null;
      cpCode?: string;
      cpType?: 'CCP' | 'OPRP';
      name?: string;
      metric?: string;
      unit?: string;
      criticalMin?: number | null;
      criticalMax?: number | null;
      warningMin?: number | null;
      warningMax?: number | null;
      monitoringMethod?: string;
      monitoringFrequencyMin?: number;
      responsibleRole?: string;
      preplannedCorrectiveAction?: string;
      validationEvidence?: string;
    };

    if (
      !body.planVersionId ||
      !body.cpCode?.trim() ||
      !body.cpType ||
      !body.name?.trim() ||
      !body.metric ||
      !body.unit?.trim() ||
      !body.monitoringMethod?.trim() ||
      !body.preplannedCorrectiveAction?.trim()
    ) {
      return NextResponse.json(
        { error: 'Nazorat nuqtasi kodi, turi, ko‘rsatkich, monitoring usuli va tuzatuvchi harakat majburiy' },
        { status: 400 }
      );
    }

    if (body.criticalMin == null && body.criticalMax == null) {
      return NextResponse.json(
        { error: 'Kamida bitta kritik limit (min yoki max) korxona tomonidan belgilanishi shart' },
        { status: 400 }
      );
    }

    const planCheck = await dbQuery<{ id: string }>(
      `SELECT id FROM haccp_plan_versions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.planVersionId, auth.tenantId]
    );
    if (!planCheck.rows[0]) {
      return NextResponse.json({ error: 'HACCP reja versiyasi korxonada topilmadi' }, { status: 404 });
    }
    if (body.hazardAnalysisId) {
      const hazCheck = await dbQuery<{ id: string }>(
        `SELECT id FROM hazard_analyses WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [body.hazardAnalysisId, auth.tenantId]
      );
      if (!hazCheck.rows[0]) {
        return NextResponse.json({ error: 'Xavf tahlili yozuvi korxonada topilmadi' }, { status: 404 });
      }
    }

    const r = await dbQuery<{ id: string }>(
      `INSERT INTO control_points (
         tenant_id, plan_version_id, hazard_analysis_id, cp_code, cp_type, name,
         metric, unit, critical_min, critical_max, warning_min, warning_max,
         monitoring_method, monitoring_frequency_min, responsible_role,
         preplanned_corrective_action, validation_evidence
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11, $12,
         $13, $14, $15, $16, $17
       ) RETURNING id`,
      [
        auth.tenantId,
        body.planVersionId,
        body.hazardAnalysisId || null,
        body.cpCode.trim().toUpperCase(),
        body.cpType,
        body.name.trim(),
        body.metric,
        body.unit.trim(),
        body.criticalMin ?? null,
        body.criticalMax ?? null,
        body.warningMin ?? null,
        body.warningMax ?? null,
        body.monitoringMethod.trim(),
        body.monitoringFrequencyMin ?? 60,
        body.responsibleRole || 'OPERATOR',
        body.preplannedCorrectiveAction.trim(),
        body.validationEvidence || '',
      ]
    );

    await writeAuditLog({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      action: 'CONTROL_POINT_CREATED',
      entityType: 'control_point',
      entityId: r.rows[0].id,
      newValue: { cpCode: body.cpCode, cpType: body.cpType, criticalMin: body.criticalMin, criticalMax: body.criticalMax },
      ipAddress: getClientIp(req),
    });

    invalidateCachePrefix(`cp:list:${auth.tenantId}`);
    return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'CCP/OPRP yaratishda xatolik' },
      { status: 400 }
    );
  }
}
