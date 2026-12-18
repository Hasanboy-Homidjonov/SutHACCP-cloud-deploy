/**
 * Performance, API p95 Latency, Payload Size, and Memory Stability Benchmark
 * Measures:
 * - Key API endpoint p50 / p95 / max latency & payload sizes
 * - Concurrent request handling (10 parallel users simulation)
 * - Streaming CSV export memory stability across 1,500+ readings
 * - Gateway batch sync latency & memory footprint
 */
import crypto from 'node:crypto';

const BASE = process.env.APP_URL || 'http://127.0.0.1:3000';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function measureEndpoint(name: string, url: string, token: string, runs = 15) {
  const times: number[] = [];
  let bytes = 0;
  let errors = 0;

  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const res = await fetch(`${BASE}${url}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const buf = await res.arrayBuffer();
    const dt = performance.now() - t0;
    times.push(dt);
    bytes = buf.byteLength;
    if (!res.ok) errors++;
  }

  times.sort((a, b) => a - b);
  return {
    name,
    runs,
    p50Ms: Number(percentile(times, 50).toFixed(1)),
    p95Ms: Number(percentile(times, 95).toFixed(1)),
    maxMs: Number(times[times.length - 1].toFixed(1)),
    payloadKb: Number((bytes / 1024).toFixed(2)),
    errorRatePct: Number(((errors / runs) * 100).toFixed(1)),
  };
}

async function runBenchmark() {
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginOrEmail: 'haccp1', password: 'Haccp2026!' }),
  });
  const loginJson = (await loginRes.json()) as { token: string; user: { tenantId: string } };
  const token = loginJson.token;

  // Seed 1,000 synthetic IoT readings via batch ingest (4 batches of 250) to test larger dataset behavior
  const devRes = await fetch(`${BASE}/api/iot/devices`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => r.json());
  const deviceId = devRes.devices[0].id;

  const beforeHealth = await fetch(`${BASE}/api/health`).then((r) => r.json());

  const ingestStart = performance.now();
  for (let b = 0; b < 4; b++) {
    const readings = Array.from({ length: 250 }, (_, i) => ({
      messageId: `bench-${Date.now()}-${b}-${i}-${crypto.randomUUID().slice(0, 6)}`,
      value: Number((74.2 + Math.sin(i / 8) * 1.1).toFixed(2)),
      measuredAt: new Date(Date.now() - (b * 250 + i) * 30_000).toISOString(),
    }));
    await fetch(`${BASE}/api/iot/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-code': 'IOT-PAST-01',
        'x-device-token': 'demo-device-secret-2026',
      },
      body: JSON.stringify({ readings }),
    });
  }
  const ingestElapsedMs = Number((performance.now() - ingestStart).toFixed(1));

  // Measure endpoints sequentially & concurrently
  const endpoints = [
    await measureEndpoint('Dashboard KPI', '/api/dashboard', token, 15),
    await measureEndpoint('Monitoring cursor (30)', '/api/monitoring?limit=30', token, 15),
    await measureEndpoint('IoT Series (bucketed 160)', `/api/iot/devices/${deviceId}/series?hours=24&maxPoints=160`, token, 15),
    await measureEndpoint('IoT Raw Readings (cursor 40)', `/api/iot/devices/${deviceId}/readings?limit=40`, token, 15),
    await measureEndpoint('Reports Summary (30d)', '/api/reports/summary?days=30', token, 15),
    await measureEndpoint('Streaming CSV Export (IoT)', '/api/reports/export?type=iot&days=30', token, 8),
  ];

  // Concurrent load check: 10 parallel requests to /api/dashboard
  const concStart = performance.now();
  const concResults = await Promise.all(
    Array.from({ length: 10 }, () =>
      fetch(`${BASE}/api/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
    )
  );
  const concMs = Number((performance.now() - concStart).toFixed(1));
  const concOk = concResults.filter((r) => r.ok).length;

  const afterHealth = await fetch(`${BASE}/api/health`).then((r) => r.json());
  const platLogin = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginOrEmail: 'platform_admin', password: 'Haccp2026!', mfaCode: '202600' }),
  }).then((r) => r.json());
  const diag = await fetch(`${BASE}/api/platform/diagnostics`, {
    headers: { Authorization: `Bearer ${platLogin.token}` },
  }).then((r) => r.json());

  console.log('\n=== PERFORMANCE & MEMORY BENCHMARK REPORT ===');
  console.log(`DB rows:`, diag.counts);
  console.log(`1,000-reading batch ingest (4x250): ${ingestElapsedMs} ms`);
  console.log(`10 parallel dashboard requests: ${concMs} ms (${concOk}/10 OK)`);
  console.log(`Server Memory Before: RSS=${beforeHealth.memoryMb.rss}MB, Heap=${beforeHealth.memoryMb.heapUsed}MB`);
  console.log(`Server Memory After:  RSS=${afterHealth.memoryMb.rss}MB, Heap=${afterHealth.memoryMb.heapUsed}MB`);
  console.table(endpoints);
}

runBenchmark().catch((err) => {
  console.error('BENCHMARK FAILED:', err);
  process.exit(1);
});
