import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'production:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery(
    `SELECT p.id, p.code, p.name, p.category, p.shelf_life_days, p.storage_temp_min::float8,
            p.storage_temp_max::float8, p.intended_use, p.allergens, p.is_active, p.created_at,
            (SELECT MAX(version_no) FROM haccp_plan_versions hv WHERE hv.product_id = p.id AND hv.tenant_id = p.tenant_id AND hv.status = 'APPROVED') AS approved_plan_version
     FROM products p
     WHERE p.tenant_id = $1
     ORDER BY p.created_at ASC
     LIMIT 100`,
    [auth.tenantId]
  );

  return NextResponse.json({ products: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'production:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      code?: string;
      name?: string;
      category?: string;
      shelfLifeDays?: number;
      storageTempMin?: number;
      storageTempMax?: number;
      intendedUse?: string;
      allergens?: string;
    };

    if (!body.code?.trim() || !body.name?.trim() || !body.category) {
      return NextResponse.json({ error: 'Mahsulot kodi, nomi va toifasi majburiy' }, { status: 400 });
    }

    const res = await dbQuery<{ id: string }>(
      `INSERT INTO products (
         tenant_id, code, name, category, shelf_life_days, storage_temp_min, storage_temp_max, intended_use, allergens
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [
        auth.tenantId,
        body.code.trim().toUpperCase(),
        body.name.trim(),
        body.category,
        body.shelfLifeDays ?? 7,
        body.storageTempMin ?? 2,
        body.storageTempMax ?? 6,
        body.intendedUse || '',
        body.allergens || 'Sut va sut oqsillari (laktoza)',
      ]
    );

    await writeAuditLog({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: res.rows[0].id,
      newValue: { code: body.code, name: body.name, category: body.category },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, id: res.rows[0].id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Mahsulot qo‘shishda xatolik' },
      { status: 400 }
    );
  }
}
