import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'platform.plans.manage');
  if (!check.ok) return check.response;

  const [plansRes, subsRes] = await Promise.all([
    dbQuery(`SELECT id, code, name, price_monthly_uzs, max_users, max_devices, is_active FROM subscription_plans ORDER BY price_monthly_uzs ASC`),
    dbQuery(
      `SELECT ts.id, ts.tenant_id, t.name AS tenant_name, sp.id AS plan_id, sp.code AS plan_code,
              sp.name AS plan_name, ts.status, ts.starts_at, ts.ends_at
       FROM tenant_subscriptions ts
       JOIN tenants t ON t.id = ts.tenant_id
       JOIN subscription_plans sp ON sp.id = ts.plan_id
       ORDER BY ts.created_at DESC`
    ),
  ]);

  return NextResponse.json({ plans: plansRes.rows, subscriptions: subsRes.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'platform.plans.manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    action?: 'CREATE_PLAN' | 'ASSIGN_SUBSCRIPTION';
    code?: string;
    name?: string;
    priceMonthlyUzs?: number;
    maxUsers?: number;
    maxDevices?: number;
    tenantId?: string;
    planId?: string;
    status?: 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELLED';
  };

  if (body.action === 'ASSIGN_SUBSCRIPTION') {
    if (!body.tenantId || !body.planId) {
      return NextResponse.json({ error: 'Korxona va tarif tanlanishi shart' }, { status: 400 });
    }
    const r = await dbQuery<{ id: string }>(
      `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, ends_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '365 days') RETURNING id`,
      [body.tenantId, body.planId, body.status || 'ACTIVE']
    );
    await writeAuditLog({
      tenantId: null,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      action: 'SUBSCRIPTION_ASSIGNED',
      entityType: 'tenant_subscription',
      entityId: r.rows[0].id,
      newValue: body,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
  }

  if (!body.code?.trim() || !body.name?.trim()) {
    return NextResponse.json({ error: 'Tarif kodi va nomi majburiy' }, { status: 400 });
  }
  const r = await dbQuery<{ id: string }>(
    `INSERT INTO subscription_plans (code, name, price_monthly_uzs, max_users, max_devices)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [
      body.code.trim().toUpperCase(),
      body.name.trim(),
      Number(body.priceMonthlyUzs || 0),
      Number(body.maxUsers || 25),
      Number(body.maxDevices || 15),
    ]
  );
  await writeAuditLog({
    tenantId: null,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'PLATFORM_PLAN_CREATED',
    entityType: 'subscription_plan',
    entityId: r.rows[0].id,
    newValue: body,
    ipAddress: getClientIp(req),
  });
  return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
}
