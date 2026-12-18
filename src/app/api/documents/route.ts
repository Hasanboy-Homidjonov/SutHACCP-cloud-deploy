import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { dbQuery, withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { sha256Hex } from '@/modules/auth/password';
import { writeAuditLog } from '@/modules/audit/service';

const ALLOWED_EXTS = new Set(['.pdf', '.txt', '.csv', '.png', '.jpg', '.jpeg', '.docx', '.xlsx']);
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'documents:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const isOp = auth.role === 'OPERATOR';
  const docs = await dbQuery(
    `SELECT d.id, d.doc_code, d.title, d.category, d.current_version_no, d.status, d.created_at
     FROM documents d
     WHERE d.tenant_id = $1
       AND ($2::boolean = FALSE OR (d.category IN ('SOP', 'INSTRUCTION') AND d.status = 'APPROVED'))
     ORDER BY d.created_at DESC
     LIMIT 200`,
    [auth.tenantId, isOp]
  );

  const versions = await dbQuery(
    `SELECT dv.id, dv.document_id, dv.version_no, dv.file_name, dv.mime_type, dv.file_size,
            dv.sha256, dv.change_note, dv.approved_at, dv.created_at,
            u1.full_name AS uploaded_by_name, u2.full_name AS approved_by_name
     FROM document_versions dv
     JOIN documents d ON d.id = dv.document_id
     LEFT JOIN users u1 ON u1.id = dv.uploaded_by
     LEFT JOIN users u2 ON u2.id = dv.approved_by
     WHERE dv.tenant_id = $1
       AND ($2::boolean = FALSE OR (d.category IN ('SOP', 'INSTRUCTION') AND d.status = 'APPROVED'))
     ORDER BY dv.version_no DESC
     LIMIT 250`,
    [auth.tenantId, isOp]
  );

  return NextResponse.json({ documents: docs.rows, versions: versions.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'documents:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const contentType = req.headers.get('content-type') || '';
    let docCode = '';
    let title = '';
    let category = 'SOP';
    let changeNote = '';
    let fileName = 'hujjat.txt';
    let mimeType = 'text/plain';
    let buffer: Buffer = Buffer.from('');
    let existingDocId: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      docCode = String(form.get('docCode') || '').trim().toUpperCase();
      title = String(form.get('title') || '').trim();
      category = String(form.get('category') || 'SOP');
      changeNote = String(form.get('changeNote') || '').trim();
      existingDocId = form.get('documentId') ? String(form.get('documentId')) : null;
      const file = form.get('file');
      if (file instanceof File) {
        const maxBytes = Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024);
        if (file.size > maxBytes) {
          return NextResponse.json({ error: `Fayl hajmi ${Math.round(maxBytes / 1024 / 1024)} MB dan oshmasligi kerak` }, { status: 400 });
        }
        const ext = path.extname(file.name).toLowerCase();
        if (!ALLOWED_EXTS.has(ext) || (file.type && !ALLOWED_MIMES.has(file.type))) {
          return NextResponse.json({ error: 'Ruxsat etilmagan fayl turi' }, { status: 400 });
        }
        fileName = path.basename(file.name).replace(/[^a-zA-Z0-9._-]/g, '_');
        mimeType = file.type || 'application/octet-stream';
        buffer = Buffer.from(await file.arrayBuffer());
      }
    } else {
      const body = (await req.json()) as {
        documentId?: string;
        docCode?: string;
        title?: string;
        category?: string;
        changeNote?: string;
        contentText?: string;
      };
      existingDocId = body.documentId || null;
      docCode = (body.docCode || '').trim().toUpperCase();
      title = (body.title || '').trim();
      category = body.category || 'SOP';
      changeNote = body.changeNote || '';
      buffer = Buffer.from(body.contentText || `${docCode} - ${title}`, 'utf8');
      fileName = `${docCode || 'DOC'}.txt`;
    }

    if (!existingDocId && (!docCode || !title)) {
      return NextResponse.json({ error: 'Hujjat kodi va nomi majburiy' }, { status: 400 });
    }

    const uploadRoot = path.resolve(process.cwd(), process.env.UPLOAD_DIR || '.data/uploads', auth.tenantId);
    await fs.promises.mkdir(uploadRoot, { recursive: true });
    const safeDiskName = `${Date.now()}-${fileName}`;
    const diskPath = path.join(uploadRoot, safeDiskName);
    await fs.promises.writeFile(diskPath, buffer);
    const checksum = sha256Hex(buffer);

    const out = await withTransaction(async (tx) => {
      let docId = existingDocId;
      let versionNo = 1;

      if (docId) {
        const dRes = await tx.query<{ current_version_no: number; status: string }>(
          `SELECT current_version_no, status FROM documents WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [docId, auth.tenantId]
        );
        if (!dRes.rows[0]) throw new Error('Hujjat topilmadi');
        versionNo = dRes.rows[0].current_version_no + 1;
        await tx.query(
          `UPDATE documents SET current_version_no = $1, status = 'DRAFT' WHERE id = $2 AND tenant_id = $3`,
          [versionNo, docId, auth.tenantId]
        );
      } else {
        const dIns = await tx.query<{ id: string }>(
          `INSERT INTO documents (tenant_id, doc_code, title, category, current_version_no, status, created_by)
           VALUES ($1, $2, $3, $4, 1, 'APPROVED', $5) RETURNING id`,
          [auth.tenantId, docCode, title, category, auth.userId]
        );
        docId = dIns.rows[0].id;
      }

      const vIns = await tx.query<{ id: string }>(
        `INSERT INTO document_versions (
           tenant_id, document_id, version_no, file_name, mime_type, file_size,
           storage_path, sha256, change_note, uploaded_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [
          auth.tenantId,
          docId,
          versionNo,
          fileName,
          mimeType,
          buffer.length,
          path.join(auth.tenantId, safeDiskName),
          checksum,
          changeNote || 'Yangi versiya yuklandi',
          auth.userId,
        ]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: existingDocId ? 'DOCUMENT_VERSION_ADDED' : 'DOCUMENT_CREATED',
          entityType: 'document',
          entityId: docId,
          newValue: { versionNo, fileName, sha256: checksum },
          ipAddress: getClientIp(req),
        },
        tx
      );

      return { documentId: docId, versionId: vIns.rows[0].id, versionNo };
    });

    return NextResponse.json({ ok: true, ...out }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Hujjat yuklashda xatolik' },
      { status: 400 }
    );
  }
}
