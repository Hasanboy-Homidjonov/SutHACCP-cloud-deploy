/**
 * Edge IoT Gateway Simulator (Demo mode)
 * Demonstrates:
 * 1. Persistent local disk queue (.data/gateway-buffer.jsonl) during internet outage
 * 2. Chunked batch upload upon reconnect
 * 3. Removal from local buffer ONLY after server HTTP 201 ACK
 * 4. Duplicate retry verification (idempotent server handling)
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const BASE_URL = process.env.APP_URL || 'http://127.0.0.1:3000';
const DEVICE_CODE = process.env.SIM_DEVICE_CODE || 'IOT-PAST-01';
const DEVICE_TOKEN = process.env.SIM_DEVICE_TOKEN || 'demo-device-secret-2026';
const BUFFER_FILE = path.resolve(process.cwd(), '.data/gateway-buffer.jsonl');

interface BufferedReading {
  messageId: string;
  value: number;
  measuredAt: string;
}

function appendToLocalBuffer(reading: BufferedReading) {
  fs.mkdirSync(path.dirname(BUFFER_FILE), { recursive: true });
  fs.appendFileSync(BUFFER_FILE, JSON.stringify(reading) + '\n', 'utf8');
}

function readLocalBuffer(): BufferedReading[] {
  if (!fs.existsSync(BUFFER_FILE)) return [];
  return fs
    .readFileSync(BUFFER_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as BufferedReading);
}

function writeLocalBuffer(remaining: BufferedReading[]) {
  fs.mkdirSync(path.dirname(BUFFER_FILE), { recursive: true });
  fs.writeFileSync(
    BUFFER_FILE,
    remaining.map((r) => JSON.stringify(r)).join('\n') + (remaining.length ? '\n' : ''),
    'utf8'
  );
}

async function flushChunked(chunkSize = 5): Promise<{ sent: number; deduplicated: number }> {
  let queue = readLocalBuffer();
  let totalSent = 0;
  let totalDedup = 0;

  while (queue.length > 0) {
    const chunk = queue.slice(0, chunkSize);
    const res = await fetch(`${BASE_URL}/api/iot/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-code': DEVICE_CODE,
        'x-device-token': DEVICE_TOKEN,
      },
      body: JSON.stringify({ readings: chunk }),
    });

    if (!res.ok) {
      throw new Error(`Server ACK rad etdi: HTTP ${res.status}`);
    }
    const json = (await res.json()) as { accepted: number; deduplicated: number };
    totalSent += json.accepted;
    totalDedup += json.deduplicated;

    // Remove ONLY after server ACK
    queue = queue.slice(chunk.length);
    writeLocalBuffer(queue);
  }

  return { sent: totalSent, deduplicated: totalDedup };
}

async function runSimulation() {
  console.log(`[Gateway Sim] Qurilma: ${DEVICE_CODE}, Server: ${BASE_URL}`);

  // Step 1: Simulate 12 readings buffered while offline (2 minutes ago -> now)
  const offlineBatch: BufferedReading[] = [];
  for (let i = 12; i >= 1; i--) {
    const ts = new Date(Date.now() - i * 10_000 - 120_000).toISOString();
    const isOut = i === 5;
    const val = isOut ? 70.4 : Number((74.6 + Math.sin(i) * 0.6).toFixed(2));
    const rec: BufferedReading = {
      messageId: `sim-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
      value: val,
      measuredAt: ts,
    };
    offlineBatch.push(rec);
    appendToLocalBuffer(rec);
  }
  console.log(`[Gateway Sim] Internet uzilgan holat: ${offlineBatch.length} ta o‘lchov mahalliy xotiraga yozildi.`);

  // Step 2: Reconnect and flush in chunks of 5
  const flush1 = await flushChunked(5);
  console.log(`[Gateway Sim] Aloqa tiklandi (1-sinxronizatsiya):`, flush1);

  // Step 3: Replay same first 3 records to prove duplicate protection
  const replayRes = await fetch(`${BASE_URL}/api/iot/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-code': DEVICE_CODE,
      'x-device-token': DEVICE_TOKEN,
    },
    body: JSON.stringify({ readings: offlineBatch.slice(0, 3) }),
  });
  const replayJson = await replayRes.json();
  console.log(`[Gateway Sim] Takroriy yuborish tekshiruvi (dublikatlar rad etilishi kerak):`, replayJson);
}

runSimulation().catch((err) => {
  console.error('[Gateway Sim] Xato:', err);
  process.exit(1);
});
