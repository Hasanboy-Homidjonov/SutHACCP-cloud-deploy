import { NextResponse } from 'next/server';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { amendMonitoringRecord } from '@/modules/monitoring/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'monitoring:amend');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  try {
    const body = (await req.json()) as { newValue?: number; reason?: string };
    if (body.newValue === undefined || !Number.isFinite(Number(body.newValue)) || !body.reason?.trim()) {
      return NextResponse.json(
        { error: 'Yangi qiymat va tuzatish sababi kiritilishi shart' },
        { status: 400 }
      );
    }

    const res = await amendMonitoringRecord({
      tenantId: auth.tenantId,
      originalRecordId: id,
      newValue: Number(body.newValue),
      reason: body.reason,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, ...res }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Tuzatishda xatolik' },
      { status: 400 }
    );
  }
}
