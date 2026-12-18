import mqtt from 'mqtt';
import { authenticateDevice, ingestDeviceReadings } from '@/modules/iot/service';
import { closeDb } from '@/db/client';

const MQTT_URL = process.env.MQTT_URL || 'mqtt://localhost:1883';
const MQTT_TOPIC = process.env.MQTT_TOPIC || 'haccp/+/devices/+/telemetry';

async function startMqttWorker() {
  console.log(`[MQTT Worker] Ulanmoqda: ${MQTT_URL}, mavzu: ${MQTT_TOPIC}`);
  const client = mqtt.connect(MQTT_URL, {
    reconnectPeriod: 5000,
    connectTimeout: 10000,
  });

  client.on('connect', () => {
    console.log('[MQTT Worker] Broker bilan aloqa o‘rnatildi');
    client.subscribe(MQTT_TOPIC, { qos: 1 }, (err) => {
      if (err) {
        console.error('[MQTT Worker] Obuna xatosi:', err.message);
      } else {
        console.log(`[MQTT Worker] Obuna muvaffaqiyatli: ${MQTT_TOPIC}`);
      }
    });
  });

  client.on('message', async (topic, payloadBuf) => {
    try {
      const parts = topic.split('/');
      // Expected: haccp/<tenantSlug>/devices/<deviceCode>/telemetry
      const deviceCodeFromTopic = parts[3] || '';
      const payload = JSON.parse(payloadBuf.toString('utf8')) as {
        deviceCode?: string;
        deviceToken?: string;
        messageId?: string;
        value?: number;
        measuredAt?: string;
        readings?: Array<{ messageId: string; value: number; measuredAt: string }>;
      };

      const code = (payload.deviceCode || deviceCodeFromTopic).toUpperCase();
      const token = payload.deviceToken || '';
      const dev = await authenticateDevice(code, token);
      if (!dev) {
        console.warn(`[MQTT Worker] Noto‘g‘ri qurilma tokeni: ${code}`);
        return;
      }

      const batch = Array.isArray(payload.readings)
        ? payload.readings
        : payload.messageId && payload.value !== undefined && payload.measuredAt
          ? [{ messageId: payload.messageId, value: Number(payload.value), measuredAt: payload.measuredAt }]
          : [];

      if (batch.length > 0) {
        const res = await ingestDeviceReadings(dev, batch);
        console.log(
          `[MQTT Worker] ${dev.device_code}: qabul=${res.accepted}, dublikat=${res.deduplicated}, og‘ish=${res.deviationsCreated}`
        );
      }
    } catch (err) {
      console.error('[MQTT Worker] Xabarni qayta ishlashda xato:', err);
    }
  });

  client.on('error', (err) => {
    console.error('[MQTT Worker] Aloqa xatosi:', err.message);
  });

  const shutdown = async () => {
    client.end(true);
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startMqttWorker().catch((err) => {
  console.error(err);
  process.exit(1);
});
