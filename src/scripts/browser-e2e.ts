/**
 * Real Browser E2E, Responsive Viewport & Page Ready Time Benchmark
 * Uses locally installed Google Chrome and Microsoft Edge via playwright-core.
 * Covers AT-10 (Mobile Operator Entry), Desktop/Tablet/Mobile layout, and <3s ready target.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.APP_URL || 'http://127.0.0.1:3000';

const BROWSER_CANDIDATES = [
  { name: 'Google Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', channel: undefined },
  { name: 'Microsoft Edge', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', channel: 'msedge' as const },
];

async function testBrowser(browserName: string, executablePath: string, channel?: 'msedge') {
  console.log(`\n=== Brauzer sinovi: ${browserName} ===`);
  let browser;
  try {
    browser = await chromium.launch({
      ...(channel ? { channel } : { executablePath }),
      headless: true,
      args: ['--no-sandbox', '--disable-gpu', '--disable-crash-reporter', '--disable-features=msEdgeUpdateLaunchServicesPreferredVersion'],
    });
  } catch (err) {
    console.warn(`[WARN] ${browserName} ushbu muhitda ishga tushmadi (Crashpad/sandbox cheklovi): ${(err as Error).message.split('\n')[0]}`);
    return false;
  }

  try {
    // 1. Desktop (1440x900) - Public -> Login -> Dashboard -> IoT -> Repeated open/close
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await desktopCtx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const tHome0 = performance.now();
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=SutHACCP IoT');
    const homeReadyMs = Math.round(performance.now() - tHome0);
    assert.ok(homeReadyMs < 3000, `Home page took ${homeReadyMs}ms (>3000ms)`);

    // Login as HACCP Manager
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
    await page.fill('input[placeholder="haccp1"]', 'haccp1');
    await page.fill('input[type="password"]', 'Haccp2026!');

    const tDash0 = performance.now();
    await Promise.all([
      page.waitForURL('**/haccp/dashboard'),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForSelector('text=Faol CCP / OPRP');
    const dashReadyMs = Math.round(performance.now() - tDash0);
    assert.ok(dashReadyMs < 3000, `Dashboard ready took ${dashReadyMs}ms (>3000ms)`);

    if (browserName === 'Google Chrome') {
      await page.screenshot({
        path: 'C:\\Users\\HP PC\\.gemini\\antigravity\\brain\\b7f5fba8-41a4-42f5-a1ab-a582902f8b05\\scratch\\ui_dashboard.png',
        fullPage: false,
      });
      // Toggle Dark Mode and verify Laptop (1366x768) layout + dark contrast
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.click('button[title="Qora fon"]');
      await page.waitForTimeout(200);
      await page.screenshot({
        path: 'C:\\Users\\HP PC\\.gemini\\antigravity\\brain\\b7f5fba8-41a4-42f5-a1ab-a582902f8b05\\scratch\\ui_dashboard_dark.png',
        fullPage: false,
      });
      // Toggle back to light mode
      await page.click('button[title="Oq fon"]');
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    // Navigate repeatedly between Dashboard, IoT, Guide, Reports (memory & listener cleanup check)
    for (const route of ['/iot', '/dashboard', '/guide', '/iot', '/dashboard', '/reports']) {
      await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(250);
    }

    if (browserName === 'Google Chrome') {
      await page.goto(`${BASE}/guide`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('text=Interaktiv CCP qaror daraxti');
      await page.screenshot({
        path: 'C:\\Users\\HP PC\\.gemini\\antigravity\\brain\\b7f5fba8-41a4-42f5-a1ab-a582902f8b05\\scratch\\ui_guide.png',
        fullPage: false,
      });
    }

    // Tablet viewport check (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Faol CCP / OPRP');

    // Verify desktop Logout confirmation modal flow
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('aside button:has-text("Chiqish")');
    await page.waitForSelector('text=Haqiqatan ham tizimdan chiqmoqchimisiz?');
    await Promise.all([
      page.waitForURL('**/login', { waitUntil: 'commit' }),
      page.click('button:has-text("Ha, chiqish")'),
    ]);

    assert.equal(errors.length, 0, `Page errors detected: ${errors.join('; ')}`);
    await desktopCtx.close();

    // 2. AT-10: Mobile (390x844) Operator Manual Monitoring Entry
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mobileCtx.newPage();
    const mErrors: string[] = [];
    mPage.on('pageerror', (e) => mErrors.push(e.message));

    await mPage.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
    await mPage.fill('input[placeholder="haccp1"]', 'operator1');
    await mPage.fill('input[type="password"]', 'Haccp2026!');

    const tOp0 = performance.now();
    await Promise.all([
      mPage.waitForURL('**/operator/dashboard'),
      mPage.click('button[type="submit"]'),
    ]);
    await mPage.waitForSelector('text=Mening liniyam va bosqichim');
    const opReadyMs = Math.round(performance.now() - tOp0);
    assert.ok(opReadyMs < 3000, `Mobile Operator page took ${opReadyMs}ms (>3000ms)`);

    // Verify 403 Forbidden guard if Operator tries to open Company Admin page manually
    await mPage.goto(`${BASE}/company/dashboard`, { waitUntil: 'networkidle' });
    await mPage.waitForSelector('text=Sizda ushbu sahifaga kirish huquqi mavjud emas');

    // Return to Operator dashboard and open Quick Measurement Entry
    await Promise.all([
      mPage.waitForURL('**/operator/dashboard', { waitUntil: 'commit' }),
      mPage.click('a:has-text("Bosh sahifaga qaytish")'),
    ]);
    await mPage.waitForSelector('text=Mening liniyam va bosqichim');
    await Promise.all([
      mPage.waitForURL('**/monitoring/manual', { waitUntil: 'commit' }),
      mPage.click('main a[href="/monitoring/manual"]'),
    ]);
    await mPage.waitForSelector('text=Tezkor qo‘lda o‘lchov kiritish');

    // Check no horizontal overflow on mobile
    const overflowPx = await mPage.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    assert.ok(overflowPx <= 2, `Mobile horizontal overflow detected: ${overflowPx}px`);

    // Submit a valid manual reading on mobile
    await mPage.fill('input[placeholder="Masalan: 74.5"]', '75.2');
    await mPage.fill('input[placeholder="Tekshiruv bo‘yicha qo‘shimcha izoh"]', 'AT-10 mobil sinovi');
    await mPage.click('button:has-text("O‘lchovni saqlash")');
    await mPage.waitForSelector('text=O‘lchov muvaffaqiyatli saqlandi.');

    assert.equal(mErrors.length, 0, `Mobile page errors: ${mErrors.join('; ')}`);
    await mobileCtx.close();

    // 3. Login Demo Quick-Fill & Register Form Real-Time Validation E2E
    const regCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const rPage = await regCtx.newPage();
    const rErrors: string[] = [];
    rPage.on('pageerror', (e) => rErrors.push(e.message));

    await rPage.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
    await rPage.click('button:has-text("HACCP menejeri")');
    const filledLogin = await rPage.inputValue('input[placeholder="haccp1"]');
    assert.equal(filledLogin, 'haccp1', 'Login demo quick-fill must populate haccp1');

    // Verify Phone + Login + Password mode on /login
    await rPage.click('button:has-text("Telefon + Login")');
    await rPage.waitForSelector('#login-phone');
    assert.equal(await rPage.inputValue('#login-phone'), '+998 90 123-45-67');
    await rPage.fill('#login-phone', '+998939998877');
    await rPage.click('button[type="submit"]');
    await rPage.waitForSelector('text=Telefon raqami, login yoki parol noto‘g‘ri');

    await rPage.goto(`${BASE}/register`, { waitUntil: 'domcontentloaded' });
    // Submit when empty -> button clickable, highlights errors and auto-focuses first invalid field
    assert.equal(await rPage.isDisabled('button[type="submit"]'), false);
    await rPage.click('button[type="submit"]');
    await rPage.waitForSelector('text=Korxonaning yuridik nomini to‘g‘ri kiriting.');
    await rPage.waitForFunction(() => document.activeElement?.id === 'reg-company-name');

    // STIR: typing letters rejected
    const stirEl = rPage.locator('#reg-stir');
    await stirEl.click();
    await stirEl.pressSequentially('abc');
    assert.equal(await stirEl.inputValue(), '');
    await rPage.waitForSelector('text=STIR faqat raqamlardan iborat bo‘lishi kerak.');

    // STIR: 7 digits -> incomplete
    await stirEl.fill('1234567');
    await rPage.waitForSelector('text=STIR aniq 9 xonali bo‘lishi kerak.');

    // STIR: paste 10 digits -> rejected, not truncated silently
    await rPage.evaluate(() => {
      const el = document.getElementById('reg-stir') as HTMLInputElement;
      const dt = new DataTransfer();
      dt.setData('text/plain', '1234567890');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await rPage.waitForSelector('text=STIR aniq 9 xonali bo‘lishi kerak.');

    // STIR: valid 9 digits with leading zero (no 0/9 counter)
    const uniqueStir = `07${Date.now().toString().slice(-7)}`;
    await stirEl.fill(uniqueStir);

    // Phone: letters blocked, manual +7 -> RU, +44 -> UK, +998774597760 -> +998 77 459-77-60 (UZ)
    const phoneEl = rPage.locator('#reg-phone');
    await phoneEl.pressSequentially('abc');
    assert.equal(await phoneEl.inputValue(), '');
    await phoneEl.fill('+79123456789');
    await rPage.waitForSelector('text=RU');
    await phoneEl.fill('+447700900077');
    await rPage.waitForSelector('text=UK');
    await rPage.evaluate(() => {
      const el = document.getElementById('reg-phone') as HTMLInputElement;
      const dt = new DataTransfer();
      dt.setData('text/plain', '+998774597760');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await rPage.waitForSelector('text=UZ');
    assert.equal(await phoneEl.inputValue(), '+998 77 459-77-60');

    // Person name: reject digits, accept Uzbek/Russian/single-word names
    await rPage.fill('#reg-contact-name', 'Hasanboy123');
    await rPage.waitForSelector('text=Ismda raqam va ruxsat etilmagan belgilar mavjud.');
    await rPage.fill('#reg-contact-name', 'Homidjonov Hasanboy Azizjon o‘g‘li');

    // Email: reject invalid, accept valid
    await rPage.fill('#reg-contact-email', 'hasanboy@');
    await rPage.waitForSelector('text=To‘g‘ri elektron pochta manzilini kiriting.');
    await rPage.fill('#reg-contact-email', 'hasanboy@company.uz');

    // Login availability: reject taken login (admin1), accept unique login
    await rPage.fill('#reg-login', 'admin1');
    await rPage.locator('#reg-login').blur();
    await rPage.waitForSelector('text=Ushbu login bilan korxona allaqachon ro‘yxatdan o‘tgan.');
    const uniqueLogin = `fargona_${Date.now().toString().slice(-6)}`;
    await rPage.fill('#reg-login', uniqueLogin);
    await rPage.waitForSelector('text=Ushbu login bo‘sh');

    // Password + confirm validation
    await rPage.fill('#reg-password', 'MilkPass2026');
    await rPage.fill('#reg-password-confirm', 'WrongPass1');
    await rPage.locator('#reg-password-confirm').blur();
    await rPage.waitForSelector('text=Parollar bir xil emas.');
    await rPage.fill('#reg-password-confirm', 'MilkPass2026');

    await rPage.fill('#reg-company-name', '“Farg‘ona Milk” MChJ');
    await rPage.fill('#reg-notes', 'Ichimlik suti, qatiq va kefir');

    await rPage.click('button[type="submit"]');
    await rPage.waitForSelector('text=So‘rovingiz muvaffaqiyatli qabul qilindi.');
    // Form cleared after success
    assert.equal(await rPage.inputValue('#reg-stir'), '');
    assert.equal(await rPage.inputValue('#reg-company-name'), '');
    assert.equal(await rPage.inputValue('#reg-login'), '');

    // Duplicate STIR submission -> 409 error, preserves form, NO success message
    await rPage.fill('#reg-company-name', 'Takroriy MChJ');
    await rPage.fill('#reg-stir', uniqueStir);
    await rPage.fill('#reg-contact-name', 'Sukarno');
    await rPage.fill('#reg-contact-email', 'dup@company.uz');
    await rPage.fill('#reg-login', `takroriy_${Date.now().toString().slice(-6)}`);
    await rPage.fill('#reg-password', 'MilkPass2026');
    await rPage.fill('#reg-password-confirm', 'MilkPass2026');
    await rPage.click('button[type="submit"]');
    await rPage.waitForSelector('text=Ushbu STIR raqami');
    assert.equal(await rPage.inputValue('#reg-stir'), uniqueStir);
    assert.equal(await rPage.locator('text=So‘rovingiz muvaffaqiyatli qabul qilindi.').count(), 0);

    assert.equal(rErrors.length, 0, `Register/Login page errors: ${rErrors.join('; ')}`);
    await regCtx.close();

    console.log(
      `[PASS] ${browserName}: Bosh sahifa=${homeReadyMs}ms, Dashboard=${dashReadyMs}ms, Mobil Operator=${opReadyMs}ms, AT-10 & Validation=PASS`
    );
    return true;
  } finally {
    await browser.close();
  }
}

async function runAllBrowsers() {
  let tested = 0;
  for (const cand of BROWSER_CANDIDATES) {
    if (fs.existsSync(cand.path)) {
      const ok = await testBrowser(cand.name, cand.path, cand.channel);
      if (ok) tested++;
    } else {
      console.log(`[SKIP] ${cand.name} topilmadi: ${cand.path}`);
    }
  }
  assert.ok(tested > 0, 'Kamida bitta lokal brauzer muvaffaqiyatli sinovdan o‘tishi kerak edi');
}

runAllBrowsers().catch((err) => {
  console.error('BROWSER E2E FAILED:', err);
  process.exit(1);
});
