import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { dbQuery, withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { sha256Hex } from '@/modules/auth/password';
import { writeAuditLog } from '@/modules/audit/service';

const ALLOWED_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.docx']);
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'haccp:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery(
    `SELECT m.id, m.user_id, m.full_name, m.position, m.haccp_role, m.qualification,
            m.responsibilities, m.phone, m.assigned_at, m.is_active, m.blocked_reason,
            m.blocked_at, m.created_at,
            m.certificate_version_id, dv.file_name AS certificate_file_name
     FROM haccp_team_members m
     LEFT JOIN document_versions dv ON dv.id = m.certificate_version_id
     WHERE m.tenant_id = $1
     ORDER BY m.is_active DESC, m.created_at ASC
     LIMIT 100`,
    [auth.tenantId]
  );

  return NextResponse.json({ members: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'haccp:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const contentType = req.headers.get('content-type') || '';
    let fullName = '';
    let position = '';
    let haccpRole = '';
    let qualification = '';
    let responsibilities = '';
    let phone = '';
    let assignedAt = new Date().toISOString().slice(0, 10);
    let certFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      fullName = String(form.get('fullName') || '').trim();
      position = String(form.get('position') || '').trim();
      haccpRole = String(form.get('haccpRole') || '').trim();
      qualification = String(form.get('qualification') || '').trim();
      responsibilities = String(form.get('responsibilities') || '').trim();
      phone = String(form.get('phone') || '').trim();
      assignedAt = String(form.get('assignedAt') || assignedAt);
      const f = form.get('certificate');
      if (f instanceof File && f.size > 0) certFile = f;
    } else {
      const body = (await req.json()) as {
        fullName?: string;
        position?: string;
        haccpRole?: string;
        qualification?: string;
        responsibilities?: string;
        phone?: string;
        assignedAt?: string;
      };
      fullName = (body.fullName || '').trim();
      position = (body.position || '').trim();
      haccpRole = (body.haccpRole || '').trim();
      qualification = (body.qualification || '').trim();
      responsibilities = (body.responsibilities || '').trim();
      phone = (body.phone || '').trim();
      if (body.assignedAt) assignedAt = body.assignedAt;
    }

    if (!fullName || !position || !haccpRole) {
      return NextResponse.json({ error: 'F.I.Sh., lavozim va HACCP roli majburiy' }, { status: 400 });
    }

    let uploadedDiskRel = '';
    let uploadedName = '';
    let uploadedMime = '';
    let uploadedSize = 0;
    let uploadedSha = '';

    if (certFile) {
      const maxBytes = Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024);
      if (certFile.size > maxBytes) {
        return NextResponse.json(
          { error: `Sertifikat fayli ${Math.round(maxBytes / 1024 / 1024)} MB dan oshmasligi kerak` },
          { status: 400 }
        );
      }
      const ext = path.extname(certFile.name).toLowerCase();
      if (!ALLOWED_EXTS.has(ext) || (certFile.type && !ALLOWED_MIMES.has(certFile.type))) {
        return NextResponse.json(
          { error: 'Faqat PDF, PNG, JPG yoki DOCX formatidagi sertifikat yuklash mumkin' },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await certFile.arrayBuffer());
      uploadedName = path.basename(certFile.name).replace(/[^a-zA-Z0-9._-]/g, '_');
      uploadedMime = certFile.type || 'application/octet-stream';
      uploadedSize = buf.length;
      uploadedSha = sha256Hex(buf);

      const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || '.data/uploads', auth.tenantId);
      await fs.promises.mkdir(uploadDir, { recursive: true });
      const diskName = `${Date.now()}-${uploadedName}`;
      await fs.promises.writeFile(path.join(uploadDir, diskName), buf);
      uploadedDiskRel = path.join(auth.tenantId, diskName);
    }

    const memberId = await withTransaction(async (tx) => {
      let certDocId: string | null = null;
      let certVerId: string | null = null;

      if (uploadedDiskRel) {
        const docCode = `CERT-${Date.now().toString(36).toUpperCase()}`;
        const dRes = await tx.query<{ id: string }>(
          `INSERT INTO documents (tenant_id, doc_code, title, category, current_version_no, status, created_by)
           VALUES ($1, $2, $3, 'CERTIFICATE', 1, 'APPROVED', $4) RETURNING id`,
          [auth.tenantId, docCode, `${fullName} — HACCP sertifikati`, auth.userId]
        );
        certDocId = dRes.rows[0].id;

        const vRes = await tx.query<{ id: string }>(
          `INSERT INTO document_versions (
             tenant_id, document_id, version_no, file_name, mime_type, file_size,
             storage_path, sha256, change_note, uploaded_by, approved_by, approved_at
           ) VALUES ($1, $2, 1, $3, $4, $5, $6, $7, 'HACCP jamoasi a’zosi sertifikati', $8, $8, NOW())
           RETURNING id`,
          [auth.tenantId, certDocId, uploadedName, uploadedMime, uploadedSize, uploadedDiskRel, uploadedSha, auth.userId]
        );
        certVerId = vRes.rows[0].id;
      }

      const r = await tx.query<{ id: string }>(
        `INSERT INTO haccp_team_members (
           tenant_id, full_name, position, haccp_role, qualification, responsibilities,
           phone, assigned_at, certificate_doc_id, certificate_version_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10) RETURNING id`,
        [
          auth.tenantId,
          fullName,
          position,
          haccpRole,
          qualification,
          responsibilities,
          phone,
          assignedAt,
          certDocId,
          certVerId,
        ]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'HACCP_TEAM_MEMBER_ADDED',
          entityType: 'haccp_team_member',
          entityId: r.rows[0].id,
          newValue: { fullName, position, haccpRole, hasCertificate: Boolean(certVerId) },
          ipAddress: getClientIp(req),
        },
        tx
      );

      return r.rows[0].id;
    });

    return NextResponse.json({ ok: true, id: memberId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Jamoa a’zosini saqlashda xatolik' },
      { status: 400 }
    );
  }
}

/**
 * Block or reactivate a HACCP team member (never hard-delete employees!).
 * If linked to a system user_id, also blocks/activates their tenant membership.
 */
export async function PATCH(req: Request) {
  const check = await requireApiAuth(req, 'haccp:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    id?: string;
    isActive?: boolean;
    reason?: string;
  };
  if (!body.id || typeof body.isActive !== 'boolean') {
    return NextResponse.json({ error: 'id va isActive holati majburiy' }, { status: 400 });
  }
  if (!body.isActive && !body.reason?.trim()) {
    return NextResponse.json({ error: 'Bloklash sababi kiritilishi shart' }, { status: 400 });
  }

  await withTransaction(async (tx) => {
    const prev = await tx.query<{ is_active: boolean; user_id: string | null; full_name: string }>(
      `SELECT is_active, user_id, full_name FROM haccp_team_members WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [body.id, auth.tenantId]
    );
    const member = prev.rows[0];
    if (!member) throw new Error('Jamoa a’zosi topilmadi');

    await tx.query(
      `UPDATE haccp_team_members
       SET is_active = $1,
           blocked_reason = $2,
           blocked_at = CASE WHEN $1 = FALSE THEN NOW() ELSE NULL END,
           blocked_by = CASE WHEN $1 = FALSE THEN $3::uuid ELSE NULL END
       WHERE id = $4 AND tenant_id = $5`,
      [body.isActive, body.isActive ? '' : (body.reason || '').trim(), auth.userId, body.id, auth.tenantId]
    );

    await writeAuditLog(
      {
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        actorName: auth.fullName,
        actorRole: auth.role,
        action: body.isActive ? 'HACCP_TEAM_MEMBER_ACTIVATED' : 'HACCP_TEAM_MEMBER_BLOCKED',
        entityType: 'haccp_team_member',
        entityId: body.id!,
        previousValue: { isActive: member.is_active },
        newValue: { isActive: body.isActive },
        reason: (body.reason || '').trim(),
        ipAddress: getClientIp(req),
      },
      tx
    );
  });

  return NextResponse.json({ ok: true });
}
