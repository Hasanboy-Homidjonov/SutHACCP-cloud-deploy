import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(
  req: Request,
  context: { params: Promise<{ versionId: string }> }
) {
  const check = await requireApiAuth(req, 'documents:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'AUDITOR') {
    return NextResponse.json(
      { error: 'Auditor (faqat o‘qish) rejimida hujjatlarni yuklab olish taqiqlangan' },
      { status: 403 }
    );
  }

  const { versionId } = await context.params;

  const res = await dbQuery<{
    file_name: string;
    mime_type: string;
    storage_path: string;
    category: string;
    status: string;
  }>(
    `SELECT dv.file_name, dv.mime_type, dv.storage_path, d.category, d.status
     FROM document_versions dv
     JOIN documents d ON d.id = dv.document_id
     WHERE dv.id = $1 AND dv.tenant_id = $2
     LIMIT 1`,
    [versionId, auth.tenantId]
  );

  const row = res.rows[0];
  if (!row) {
    return NextResponse.json({ error: 'Hujjat versiyasi topilmadi' }, { status: 404 });
  }
  if (auth.role === 'OPERATOR' && (!['SOP', 'INSTRUCTION'].includes(row.category) || row.status !== 'APPROVED')) {
    return NextResponse.json({ error: 'Operator faqat tasdiqlangan SOP va yo‘riqnomalarni yuklab olishi mumkin' }, { status: 403 });
  }

  const uploadBase = path.resolve(process.cwd(), process.env.UPLOAD_DIR || '.data/uploads');
  const fullPath = path.resolve(uploadBase, row.storage_path);
  let fileExists = false;
  if (fullPath.startsWith(uploadBase)) {
    try {
      await fs.promises.access(fullPath);
      fileExists = true;
    } catch {
      fileExists = false;
    }
  }

  if (!fileExists) {
    return new NextResponse(`HACCP Hujjat: ${row.file_name}\nKorxona: ${auth.tenantName}\n`, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${row.file_name}"`,
      },
    });
  }

  const data = await fs.promises.readFile(fullPath);
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': row.mime_type || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${row.file_name}"`,
    },
  });
}
