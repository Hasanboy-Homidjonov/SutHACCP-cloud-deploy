import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, ['production.view', 'monitoring.create', 'laboratory.view']);
  if (!check.ok) return check.response;
  const { auth } = check;

  const [rawRes, prodRes, shipRes] = await Promise.all([
    dbQuery(
      `SELECT id, batch_code, supplier_name, received_at, quantity_liters::float8, temp_c::float8,
              organoleptic_ok, antibiotic_test_ok, acidity_t::float8, fat_pct::float8, status
       FROM raw_milk_batches WHERE tenant_id = $1 ORDER BY received_at DESC LIMIT 50`,
      [auth.tenantId]
    ),
    dbQuery(
      `SELECT b.id, b.batch_code, b.product_id, p.name AS product_name, b.raw_milk_batch_id,
              r.batch_code AS raw_batch_code, r.supplier_name,
              b.planned_qty::float8, b.actual_qty::float8, b.unit, b.started_at, b.expiry_at, b.status
       FROM production_batches b
       JOIN products p ON p.id = b.product_id
       LEFT JOIN raw_milk_batches r ON r.id = b.raw_milk_batch_id
       WHERE b.tenant_id = $1
       ORDER BY b.started_at DESC, b.id DESC LIMIT 50`,
      [auth.tenantId]
    ),
    dbQuery(
      `SELECT s.id, s.shipment_code, s.customer_name, s.vehicle_no, s.dispatch_temp_c::float8,
              s.quantity::float8, s.unit, s.dispatched_at, b.batch_code AS production_batch_code,
              p.name AS product_name, r.batch_code AS raw_batch_code
       FROM shipment_batches s
       JOIN production_batches b ON b.id = s.production_batch_id
       JOIN products p ON p.id = b.product_id
       LEFT JOIN raw_milk_batches r ON r.id = b.raw_milk_batch_id
       WHERE s.tenant_id = $1
       ORDER BY s.dispatched_at DESC LIMIT 50`,
      [auth.tenantId]
    ),
  ]);

  return NextResponse.json({
    rawMilkBatches: rawRes.rows,
    productionBatches: prodRes.rows,
    shipmentBatches: shipRes.rows,
  });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'batches:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      kind?: 'RAW_MILK' | 'PRODUCTION' | 'SHIPMENT';
      batchCode?: string;
      supplierName?: string;
      quantityLiters?: number;
      tempC?: number;
      organolepticOk?: boolean;
      antibioticTestOk?: boolean;
      productId?: string;
      rawMilkBatchId?: string | null;
      plannedQty?: number;
      unit?: string;
      productionBatchId?: string;
      customerName?: string;
      vehicleNo?: string;
      dispatchTempC?: number;
    };

    if (body.kind === 'RAW_MILK') {
      if (!body.batchCode?.trim() || !body.supplierName?.trim()) {
        return NextResponse.json({ error: 'Xom sut partiya kodi va yetkazib beruvchi majburiy' }, { status: 400 });
      }
      const status = body.antibioticTestOk === false ? 'REJECTED' : 'ACCEPTED';
      const r = await dbQuery<{ id: string }>(
        `INSERT INTO raw_milk_batches (
           tenant_id, batch_code, supplier_name, quantity_liters, temp_c,
           organoleptic_ok, antibiotic_test_ok, status, recorded_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          auth.tenantId,
          body.batchCode.trim().toUpperCase(),
          body.supplierName.trim(),
          body.quantityLiters ?? 1000,
          body.tempC ?? 4.0,
          body.organolepticOk ?? true,
          body.antibioticTestOk ?? true,
          status,
          auth.userId,
        ]
      );
      await writeAuditLog({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        actorName: auth.fullName,
        actorRole: auth.role,
        action: 'RAW_MILK_BATCH_CREATED',
        entityType: 'raw_milk_batch',
        entityId: r.rows[0].id,
        newValue: { batchCode: body.batchCode, status },
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
    }

    if (body.kind === 'PRODUCTION') {
      if (!body.batchCode?.trim() || !body.productId) {
        return NextResponse.json({ error: 'Partiya kodi va mahsulot majburiy' }, { status: 400 });
      }
      const prodCheck = await dbQuery<{ id: string }>(
        `SELECT id FROM products WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [body.productId, auth.tenantId]
      );
      if (!prodCheck.rows[0]) {
        return NextResponse.json({ error: 'Mahsulot korxonada topilmadi' }, { status: 404 });
      }
      if (body.rawMilkBatchId) {
        const rawCheck = await dbQuery<{ id: string }>(
          `SELECT id FROM raw_milk_batches WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [body.rawMilkBatchId, auth.tenantId]
        );
        if (!rawCheck.rows[0]) {
          return NextResponse.json({ error: 'Xom sut partiyasi korxonada topilmadi' }, { status: 404 });
        }
      }
      const r = await dbQuery<{ id: string }>(
        `INSERT INTO production_batches (
           tenant_id, product_id, raw_milk_batch_id, batch_code, planned_qty, unit, expiry_at, status, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6, NOW() + INTERVAL '7 days', 'IN_PROGRESS', $7
         ) RETURNING id`,
        [
          auth.tenantId,
          body.productId,
          body.rawMilkBatchId || null,
          body.batchCode.trim().toUpperCase(),
          body.plannedQty ?? 1000,
          body.unit || 'kg',
          auth.userId,
        ]
      );
      await writeAuditLog({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        actorName: auth.fullName,
        actorRole: auth.role,
        action: 'PRODUCTION_BATCH_CREATED',
        entityType: 'production_batch',
        entityId: r.rows[0].id,
        newValue: { batchCode: body.batchCode, productId: body.productId },
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
    }

    if (body.kind === 'SHIPMENT') {
      if (!body.batchCode?.trim() || !body.productionBatchId || !body.customerName?.trim()) {
        return NextResponse.json({ error: 'Jo‘natma kodi, ishlab chiqarish partiyasi va mijoz majburiy' }, { status: 400 });
      }
      const pbCheck = await dbQuery<{ id: string }>(
        `SELECT id FROM production_batches WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [body.productionBatchId, auth.tenantId]
      );
      if (!pbCheck.rows[0]) {
        return NextResponse.json({ error: 'Ishlab chiqarish partiyasi korxonada topilmadi' }, { status: 404 });
      }
      const r = await dbQuery<{ id: string }>(
        `INSERT INTO shipment_batches (
           tenant_id, production_batch_id, shipment_code, customer_name, vehicle_no, dispatch_temp_c, quantity, unit, recorded_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          auth.tenantId,
          body.productionBatchId,
          body.batchCode.trim().toUpperCase(),
          body.customerName.trim(),
          body.vehicleNo || '',
          body.dispatchTempC ?? 4.0,
          body.plannedQty ?? 500,
          body.unit || 'kg',
          auth.userId,
        ]
      );
      return NextResponse.json({ ok: true, id: r.rows[0].id }, { status: 201 });
    }

    return NextResponse.json({ error: 'Noto‘g‘ri partiya turi' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Partiya saqlashda xatolik' },
      { status: 400 }
    );
  }
}
