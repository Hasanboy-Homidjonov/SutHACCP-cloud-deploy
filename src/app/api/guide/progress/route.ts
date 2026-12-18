import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';
import { HACCP_GUIDE_STEPS } from '@/modules/guide/data';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'guide:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery<{ step_key: string; completed: boolean; notes: string; updated_at: string }>(
    `SELECT step_key, completed, notes, updated_at FROM haccp_guide_progress WHERE tenant_id = $1`,
    [auth.tenantId]
  );

  const progressMap = new Map(res.rows.map((r) => [r.step_key, r]));
  const steps = HACCP_GUIDE_STEPS.map((s) => ({
    ...s,
    completed: progressMap.get(s.stepKey)?.completed ?? false,
    notes: progressMap.get(s.stepKey)?.notes ?? '',
    updatedAt: progressMap.get(s.stepKey)?.updated_at ?? null,
  }));

  return NextResponse.json({ steps });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'guide:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as { stepKey?: string; completed?: boolean; notes?: string };
  if (!body.stepKey) {
    return NextResponse.json({ error: 'stepKey majburiy' }, { status: 400 });
  }

  await dbQuery(
    `INSERT INTO haccp_guide_progress (tenant_id, step_key, completed, notes, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (tenant_id, step_key)
     DO UPDATE SET completed = EXCLUDED.completed, notes = EXCLUDED.notes, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [auth.tenantId, body.stepKey, Boolean(body.completed), body.notes || '', auth.userId]
  );

  return NextResponse.json({ ok: true });
}
