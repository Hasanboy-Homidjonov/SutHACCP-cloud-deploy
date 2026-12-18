import { NextResponse } from 'next/server';
import { withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'deviations:close');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  try {
    const body = (await req.json()) as {
      productDisposition?: 'RELEASED_AFTER_EVAL' | 'HOLD' | 'REWORK' | 'DISPOSED';
      verificationNote?: string;
    };

    if (!body.productDisposition) {
      return NextResponse.json(
        { error: 'Mahsulot taqdiri (chiqarish, HOLD, qayta ishlash yoki utilizatsiya) tanlanishi shart' },
        { status: 400 }
      );
    }

    await withTransaction(async (tx) => {
      const devRes = await tx.query<{ id: string; status: string }>(
        `SELECT id, status FROM deviations WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, auth.tenantId]
      );
      if (!devRes.rows[0]) throw new Error('Og‘ish hodisasi topilmadi');

      await tx.query(
        `UPDATE deviations
         SET status = 'CLOSED', product_disposition = $1, closed_by = $2, closed_at = NOW()
         WHERE id = $3 AND tenant_id = $4`,
        [body.productDisposition, auth.userId, id, auth.tenantId]
      );

      await tx.query(
        `UPDATE corrective_actions
         SET verified_by = $1, verified_at = NOW(), verification_note = COALESCE($2, verification_note)
         WHERE deviation_id = $3 AND tenant_id = $4`,
        [auth.userId, body.verificationNote || 'Tasdiqlandi', id, auth.tenantId]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'DEVIATION_CLOSED',
          entityType: 'deviation',
          entityId: id,
          previousValue: { status: devRes.rows[0].status },
          newValue: { status: 'CLOSED', productDisposition: body.productDisposition },
          reason: body.verificationNote || '',
          ipAddress: getClientIp(req),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Og‘ishni yopishda xatolik' },
      { status: 400 }
    );
  }
}
