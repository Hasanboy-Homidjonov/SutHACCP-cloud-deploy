import { NextResponse } from 'next/server';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { listMonitoringRecordsCursor, recordManualMonitoring } from '@/modules/monitoring/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'monitoring:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const url = new URL(req.url);
  const journalType = url.searchParams.get('journalType') || undefined;
  const status = url.searchParams.get('status') || undefined;
  const cursorTime = url.searchParams.get('cursorTime') || undefined;
  const cursorId = url.searchParams.get('cursorId') || undefined;
  const limit = Number(url.searchParams.get('limit') || 30);

  const data = await listMonitoringRecordsCursor({
    tenantId: auth.tenantId,
    journalType,
    status,
    cursorTime,
    cursorId,
    limit,
    restrictToLineIds: auth.role === 'OPERATOR' ? auth.assignedLineIds : undefined,
    restrictToUserId: auth.role === 'OPERATOR' ? auth.userId : undefined,
  });

  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'monitoring:manual_write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      siteId?: string | null;
      lineId?: string | null;
      productId?: string | null;
      productionBatchId?: string | null;
      controlPointId?: string | null;
      journalType?: 'RECEIVING' | 'PASTEURIZATION' | 'COOLING' | 'FERMENTATION' | 'PACKAGING' | 'STORAGE' | 'SANITATION';
      metric?: string;
      value?: number;
      unit?: string;
      measuredAt?: string;
      note?: string;
      clientRequestId?: string;
    };

    if (!body.journalType || !body.metric?.trim() || body.value === undefined || !Number.isFinite(Number(body.value)) || !body.unit?.trim()) {
      return NextResponse.json(
        { error: 'Jurnal turi, ko‘rsatkich, raqamli qiymat va o‘lchov birligi majburiy' },
        { status: 400 }
      );
    }

    // Enforce Operator line restriction on server
    let resolvedLineId = body.lineId || null;
    if (auth.role === 'OPERATOR' && auth.assignedLineIds.length > 0) {
      if (resolvedLineId && !auth.assignedLineIds.includes(resolvedLineId)) {
        return NextResponse.json(
          { error: 'Siz faqat o‘zingizga biriktirilgan liniya bo‘yicha o‘lchov kiritishingiz mumkin' },
          { status: 403 }
        );
      }
      if (!resolvedLineId) resolvedLineId = auth.assignedLineIds[0];
    }

    const res = await recordManualMonitoring({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      ipAddress: getClientIp(req),
      siteId: body.siteId,
      lineId: resolvedLineId,
      productId: body.productId,
      productionBatchId: body.productionBatchId,
      controlPointId: body.controlPointId,
      journalType: body.journalType,
      metric: body.metric.trim(),
      value: Number(body.value),
      unit: body.unit.trim(),
      measuredAt: body.measuredAt,
      note: body.note,
      clientRequestId: body.clientRequestId,
    });

    return NextResponse.json({ ok: true, ...res }, { status: res.deduplicated ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Monitoring yozuvini saqlashda xatolik' },
      { status: 400 }
    );
  }
}
