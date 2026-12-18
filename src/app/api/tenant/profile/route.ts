import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { hasPermission } from '@/modules/auth/rbac';
import { writeAuditLog } from '@/modules/audit/service';
import { getOrSetCache, invalidateCachePrefix } from '@/lib/ttlCache';

export async function GET(req: Request) {
  const check = await requireApiAuth(req);
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Platforma administratori korxona profilini o‘qimaydi' }, { status: 403 });
  }

  const linesKey = auth.role === 'OPERATOR' ? auth.assignedLineIds.join(',') : 'all';
  const cacheKey = `tenant:profile:${auth.tenantId}:${auth.role}:${linesKey}`;

  const payload = await getOrSetCache(cacheKey, 30_000, async () => {
    const linesRes = await dbQuery<{ id: string; site_id: string; name: string; code: string; is_active: boolean; site_name: string }>(
      `SELECT l.id, l.site_id, l.name, l.code, l.is_active, s.name AS site_name
       FROM lines l JOIN sites s ON s.id = l.site_id
       WHERE l.tenant_id = $1
         AND ($2::boolean = FALSE OR l.id = ANY($3::uuid[]))
       ORDER BY l.created_at ASC`,
      [
        auth.tenantId,
        auth.role === 'OPERATOR' && auth.assignedLineIds.length > 0,
        auth.assignedLineIds,
      ]
    );

    // Non-admins only receive their allowed lines list (least-privilege isolation)
    if (!hasPermission(auth.role, 'tenant:manage')) {
      return {
        tenant: null,
        sites: [],
        lines: linesRes.rows,
        equipment: [],
      };
    }

    const tenantRes = await dbQuery(
      `SELECT id, name, slug, stir_code, legal_address, phone, email, status, timezone, locale, retention_days
       FROM tenants WHERE id = $1 LIMIT 1`,
      [auth.tenantId]
    );
    const sites = await dbQuery(
      `SELECT id, name, address, site_type FROM sites WHERE tenant_id = $1 ORDER BY created_at ASC`,
      [auth.tenantId]
    );
    const equipment = await dbQuery(
      `SELECT id, site_id, line_id, name, code, equipment_type FROM equipment WHERE tenant_id = $1 ORDER BY created_at ASC`,
      [auth.tenantId]
    );

    return {
      tenant: tenantRes.rows[0],
      sites: sites.rows,
      lines: linesRes.rows,
      equipment: equipment.rows,
    };
  });

  return NextResponse.json(payload);
}

export async function PATCH(req: Request) {
  const check = await requireApiAuth(req, 'tenant:manage');
  if (!check.ok) return check.response;
  const { auth } = check;
  invalidateCachePrefix(`tenant:profile:${auth.tenantId}`);

  const body = (await req.json()) as {
    action?: 'UPDATE_PROFILE' | 'ADD_SITE' | 'ADD_LINE' | 'ADD_EQUIPMENT';
    name?: string;
    legalAddress?: string;
    phone?: string;
    email?: string;
    timezone?: string;
    retentionDays?: number;
    siteId?: string;
    lineId?: string;
    code?: string;
    siteType?: string;
    equipmentType?: string;
  };

  if (body.action === 'ADD_SITE') {
    if (!body.name?.trim()) return NextResponse.json({ error: 'Sex/obyekt nomi majburiy' }, { status: 400 });
    const r = await dbQuery<{ id: string }>(
      `INSERT INTO sites (tenant_id, name, address, site_type) VALUES ($1, $2, $3, $4) RETURNING id`,
      [auth.tenantId, body.name.trim(), (body.legalAddress || '').trim(), (body.siteType || 'Zavod').trim()]
    );
    return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
  }

  if (body.action === 'ADD_LINE') {
    if (!body.siteId || !body.name?.trim() || !body.code?.trim()) {
      return NextResponse.json({ error: 'Sex, liniya nomi va kodi majburiy' }, { status: 400 });
    }
    const siteCheck = await dbQuery<{ id: string }>(
      `SELECT id FROM sites WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.siteId, auth.tenantId]
    );
    if (!siteCheck.rows[0]) {
      return NextResponse.json({ error: 'Tanlangan sex korxonada topilmadi' }, { status: 404 });
    }
    const r = await dbQuery<{ id: string }>(
      `INSERT INTO lines (tenant_id, site_id, name, code) VALUES ($1, $2, $3, $4) RETURNING id`,
      [auth.tenantId, body.siteId, body.name.trim(), body.code.trim().toUpperCase()]
    );
    return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
  }

  if (body.action === 'ADD_EQUIPMENT') {
    if (!body.siteId || !body.name?.trim() || !body.code?.trim()) {
      return NextResponse.json({ error: 'Sex, uskuna nomi va kodi majburiy' }, { status: 400 });
    }
    const siteCheck = await dbQuery<{ id: string }>(
      `SELECT id FROM sites WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [body.siteId, auth.tenantId]
    );
    if (!siteCheck.rows[0]) {
      return NextResponse.json({ error: 'Tanlangan sex korxonada topilmadi' }, { status: 404 });
    }
    if (body.lineId) {
      const lineCheck = await dbQuery<{ id: string }>(
        `SELECT id FROM lines WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [body.lineId, auth.tenantId]
      );
      if (!lineCheck.rows[0]) {
        return NextResponse.json({ error: 'Tanlangan liniya korxonada topilmadi' }, { status: 404 });
      }
    }
    const r = await dbQuery<{ id: string }>(
      `INSERT INTO equipment (tenant_id, site_id, line_id, name, code, equipment_type)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        auth.tenantId,
        body.siteId,
        body.lineId || null,
        body.name.trim(),
        body.code.trim().toUpperCase(),
        (body.equipmentType || 'Texnologik uskuna').trim(),
      ]
    );
    return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
  }

  await dbQuery(
    `UPDATE tenants
     SET name = COALESCE($1, name),
         legal_address = COALESCE($2, legal_address),
         phone = COALESCE($3, phone),
         email = COALESCE($4, email),
         timezone = COALESCE($5, timezone),
         retention_days = COALESCE($6, retention_days),
         updated_at = NOW()
     WHERE id = $7`,
    [
      body.name?.trim() || null,
      body.legalAddress ?? null,
      body.phone ?? null,
      body.email ?? null,
      body.timezone ?? null,
      body.retentionDays ? Math.max(30, Math.min(3650, body.retentionDays)) : null,
      auth.tenantId,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'TENANT_PROFILE_UPDATED',
    entityType: 'tenant',
    entityId: auth.tenantId,
    newValue: body,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
