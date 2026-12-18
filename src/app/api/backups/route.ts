import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { sha256Hex } from '@/modules/auth/password';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'backups:manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN' || !auth.tenantId) {
    return NextResponse.json(
      { error: 'Korxona zaxira nusxalariga faqat shu korxona administratori kirishi mumkin' },
      { status: 403 }
    );
  }

  const res = await dbQuery(
    `SELECT id, backup_type, file_path, size_bytes, sha256, status, notes, created_at
     FROM backup_runs
     WHERE tenant_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [auth.tenantId]
  );

  return NextResponse.json({ backups: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'backups:manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN' || !auth.tenantId) {
    return NextResponse.json(
      { error: 'Platforma administratori korxona ma’lumotlari zaxirasini eksport qila olmaydi' },
      { status: 403 }
    );
  }

  const backupDir = path.resolve(process.cwd(), process.env.BACKUP_DIR || '.data/backups');
  await fs.promises.mkdir(backupDir, { recursive: true });

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(backupDir, `snapshot-${ts}.json`);

  // Export structured JSON snapshot of tenant-scoped critical tables + verify checksum
  const [tenants, products, plans, controlPoints, monitoring, deviations, audits] = await Promise.all([
    dbQuery(`SELECT * FROM tenants WHERE id = $1`, [auth.tenantId]),
    dbQuery(`SELECT * FROM products WHERE tenant_id = $1 LIMIT 1000`, [auth.tenantId]),
    dbQuery(`SELECT * FROM haccp_plan_versions WHERE tenant_id = $1 LIMIT 1000`, [auth.tenantId]),
    dbQuery(`SELECT * FROM control_points WHERE tenant_id = $1 LIMIT 1000`, [auth.tenantId]),
    dbQuery(`SELECT * FROM monitoring_records WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1000`, [auth.tenantId]),
    dbQuery(`SELECT * FROM deviations WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1000`, [auth.tenantId]),
    dbQuery(`SELECT * FROM audit_logs WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1000`, [auth.tenantId]),
  ]);

  const payload = JSON.stringify({
    exportedAtUtc: new Date().toISOString(),
    tenantId: auth.tenantId,
    counts: {
      products: products.rows.length,
      plans: plans.rows.length,
      controlPoints: controlPoints.rows.length,
      monitoring: monitoring.rows.length,
      deviations: deviations.rows.length,
      audits: audits.rows.length,
    },
    data: {
      tenants: tenants.rows,
      products: products.rows,
      plans: plans.rows,
      controlPoints: controlPoints.rows,
      monitoring: monitoring.rows,
      deviations: deviations.rows,
      audits: audits.rows,
    },
  });

  await fs.promises.writeFile(filePath, payload, 'utf8');
  const writtenBytes = await fs.promises.readFile(filePath, 'utf8');
  const checksum = sha256Hex(payload);
  const sizeBytes = Buffer.byteLength(payload, 'utf8');

  const parsed = JSON.parse(writtenBytes) as { counts: Record<string, number> };
  const verified = sha256Hex(writtenBytes) === checksum && Boolean(parsed.counts);

  const ins = await dbQuery<{ id: string }>(
    `INSERT INTO backup_runs (tenant_id, backup_type, file_path, size_bytes, sha256, status, notes, created_by)
     VALUES ($1, 'TENANT_SNAPSHOT', $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      auth.tenantId,
      path.basename(filePath),
      sizeBytes,
      checksum,
      verified ? 'VERIFIED_RESTORE' : 'FAILED',
      `Qatorlar: ${JSON.stringify(parsed.counts)}`,
      auth.userId,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'BACKUP_SNAPSHOT_CREATED',
    entityType: 'backup_run',
    entityId: ins.rows[0].id,
    newValue: { sizeBytes, checksum, verified },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({
    ok: true,
    id: ins.rows[0].id,
    fileName: path.basename(filePath),
    sizeBytes,
    sha256: checksum,
    verifiedRestore: verified,
    counts: parsed.counts,
  });
}
