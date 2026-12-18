import { NextResponse } from 'next/server';
import { authenticateDevice, ingestDeviceReadings, type IngestReadingPayload } from '@/modules/iot/service';

export async function POST(req: Request) {
  try {
    const deviceCode = req.headers.get('x-device-code') || '';
    const deviceToken = req.headers.get('x-device-token') || '';
    const body = (await req.json()) as {
      deviceCode?: string;
      deviceToken?: string;
      messageId?: string;
      value?: number;
      measuredAt?: string;
      productionBatchId?: string | null;
      readings?: IngestReadingPayload[];
    };

    const code = (deviceCode || body.deviceCode || '').trim().toUpperCase();
    const token = (deviceToken || body.deviceToken || '').trim();

    const device = await authenticateDevice(code, token);
    if (!device) {
      return NextResponse.json(
        { error: 'Qurilma identifikatsiyasi yoki tokeni noto‘g‘ri' },
        { status: 401 }
      );
    }

    const batch: IngestReadingPayload[] = Array.isArray(body.readings)
      ? body.readings
      : body.messageId && body.value !== undefined && body.measuredAt
        ? [
            {
              messageId: body.messageId,
              value: Number(body.value),
              measuredAt: body.measuredAt,
              productionBatchId: body.productionBatchId ?? null,
            },
          ]
        : [];

    if (batch.length === 0) {
      return NextResponse.json({ error: 'Hech qanday yaroqli o‘lchov berilmadi' }, { status: 400 });
    }

    const result = await ingestDeviceReadings(device, batch);
    return NextResponse.json({ ok: true, deviceCode: device.device_code, ...result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'IoT ingest xatosi' },
      { status: 400 }
    );
  }
}
