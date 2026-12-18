import { spawn, execSync } from 'node:child_process';

const port = process.env.TEST_PORT || '3000';
const baseUrl = `http://127.0.0.1:${port}`;

function runStep(cmd) {
  console.log(`\n==============================\nRUNNING: ${cmd}\n==============================`);
  execSync(cmd, { stdio: 'inherit', env: { ...process.env, APP_URL: baseUrl } });
}

async function waitForHealth(url, timeoutMs = 30000) {
  const start = Date.now();
  let lastInfo = 'no response';
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastInfo = `HTTP ${res.status}: ${await res.text().catch(() => '')}`;
    } catch (e) {
      lastInfo = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server health check timed out (${lastInfo})`);
}

async function main() {
  const server = spawn('npx', ['next', 'start', '-p', port, '-H', '127.0.0.1'], {
    stdio: 'pipe',
    shell: true,
    env: { ...process.env, PORT: port, TELEGRAM_BOT_TOKEN: '' },
  });

  server.stdout.on('data', (d) => process.stdout.write(`[next] ${d}`));
  server.stderr.on('data', (d) => process.stderr.write(`[next-err] ${d}`));

  try {
    await waitForHealth(`${baseUrl}/api/health`);
    console.log(`Server ready at ${baseUrl}`);

    runStep('npm run test:acceptance');
    runStep('npm run iot:gateway-sim');
    runStep('npm run test:perf');
    runStep('npm run test:e2e');
    console.log('\nALL ACCEPTANCE, GATEWAY, PERFORMANCE & BROWSER E2E TESTS PASSED!');
  } finally {
    if (process.platform === 'win32' && server.pid) {
      try {
        execSync(`taskkill /PID ${server.pid} /T /F`, { stdio: 'ignore' });
      } catch {
        server.kill('SIGKILL');
      }
    } else {
      server.kill('SIGKILL');
    }
    server.stdout.destroy();
    server.stderr.destroy();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('CHECK RUNNER FAILED:', err);
    process.exit(1);
  });
