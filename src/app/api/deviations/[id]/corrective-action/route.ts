import { NextResponse } from 'next/server';
import { withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'deviations.manage');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  try {
    const body = (await req.json()) as {
      rootCause?: string;
      productImpact?: string;
      immediateAction?: string;
      preventiveAction?: string;
      productDisposition?: 'PENDING_REVIEW' | 'RELEASED_AFTER_EVAL' | 'HOLD' | 'REWORK' | 'DISPOSED';
    };

    if (!body.rootCause?.trim() || !body.productImpact?.trim() || !body.immediateAction?.trim()) {
      return NextResponse.json(
        { error: 'Sabab, mahsulotga ta’sir va zudlikdagi chora kiritilishi shart' },
        { status: 400 }
      );
    }

    const actionId = await withTransaction(async (tx) => {
      const devRes = await tx.query<{ id: string; status: string }>(
        `SELECT id, status FROM deviations WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, auth.tenantId]
      );
      if (!devRes.rows[0]) throw new Error('Og‘ish hodisasi topilmadi');

      const caRes = await tx.query<{ id: string }>(
        `INSERT INTO corrective_actions (
           tenant_id, deviation_id, root_cause, product_impact, immediate_action,
           preventive_action, responsible_user_id, completed_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) RETURNING id`,
        [
          auth.tenantId,
          id,
          body.rootCause!.trim(),
          body.productImpact!.trim(),
          body.immediateAction!.trim(),
          body.preventiveAction || '',
          auth.userId,
        ]
      );

      await tx.query(
        `UPDATE deviations
         SET status = 'PENDING_APPROVAL',
             product_disposition = COALESCE($1, product_disposition)
         WHERE id = $2 AND tenant_id = $3`,
        [body.productDisposition || null, id, auth.tenantId]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'CORRECTIVE_ACTION_RECORDED',
          entityType: 'deviation',
          entityId: id,
          newValue: {
            correctiveActionId: caRes.rows[0].id,
            productDisposition: body.productDisposition,
          },
          ipAddress: getClientIp(req),
        },
        tx
      );

      return caRes.rows[0].id;
    });

    return NextResponse.json({ ok: true, id: actionId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Tuzatuvchi harakatni saqlashda xatolik' },
      { status: 400 }
    );
  }
}
