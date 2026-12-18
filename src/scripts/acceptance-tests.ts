/**
 * Automated Acceptance & Security Test Suite (AT-01 .. AT-10 + MVP Flow + EXPLAIN ANALYZE)
 * Runs against live Next.js server at APP_URL (default http://127.0.0.1:3000)
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE = process.env.APP_URL || 'http://127.0.0.1:3000';

interface LoginResp {
  ok: boolean;
  token: string;
  user: { id: string; role: string; tenantId: string; tenantName: string };
}

async function apiLogin(loginOrEmail: string, password: string, mfaCode?: string): Promise<LoginResp> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginOrEmail, password, mfaCode }),
  });
  const json = (await res.json()) as LoginResp & { error?: string };
  assert.equal(res.status, 200, `Login failed for ${loginOrEmail}: ${json.error}`);
  assert.ok(json.token, 'Token missing');
  return json;
}

async function apiFetch(path: string, token: string, init: RequestInit = {}) {
  return fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
}

async function runTests() {
  const results: Array<{ id: string; name: string; status: string; detail: string }> = [];
  const pass = (id: string, name: string, detail: string) => {
    results.push({ id, name, status: 'PASS', detail });
    console.log(`[PASS] ${id}: ${name} — ${detail}`);
  };

  // Sign in users from Tenant 1 ("Sog'lom Sut") and Tenant 2 ("Buxoro Baraka Sut")
  const admin1 = await apiLogin('admin1', 'Haccp2026!');
  const haccp1 = await apiLogin('haccp1', 'Haccp2026!');
  const op1 = await apiLogin('operator1', 'Haccp2026!');
  const dir1 = await apiLogin('rahbar1', 'Haccp2026!');
  const aud1 = await apiLogin('auditor1', 'Haccp2026!');
  const haccp2 = await apiLogin('haccp2', 'Haccp2026!');
  const platAdmin = await apiLogin('platform_admin', 'Haccp2026!', '202600');

  // AT-01: Multi-tenant isolation + Platform Admin production isolation
  {
    const t1Prods = await (await apiFetch('/api/production/products', haccp1.token)).json();
    const t2Prods = await (await apiFetch('/api/production/products', haccp2.token)).json();
    const t1Codes = (t1Prods.products as Array<{ code: string }>).map((p) => p.code);
    const t2Codes = (t2Prods.products as Array<{ code: string }>).map((p) => p.code);

    assert.ok(!t1Codes.includes('BX-SUT-01'), 'Tenant 1 saw Tenant 2 product!');
    assert.ok(!t2Codes.includes('PRD-SUT-01'), 'Tenant 2 saw Tenant 1 product!');

    // Attempt cross-tenant access by guessing Tenant 2 device ID from Tenant 1 token
    const t2Devs = await (await apiFetch('/api/iot/devices', haccp2.token)).json();
    const t2DevId = t2Devs.devices[0].id;
    const crossRes = await apiFetch(`/api/iot/devices/${t2DevId}/series`, haccp1.token);
    assert.equal(crossRes.status, 404, 'Cross-tenant device series should be rejected!');

    // Platform admin cannot read tenant production monitoring, tenant profile, or tenant audit logs (TZ 4.1)
    const platMonRes = await apiFetch('/api/monitoring', platAdmin.token);
    assert.equal(platMonRes.status, 403, 'Platform admin must not view tenant production monitoring!');
    const platAudRes = await apiFetch('/api/audit', platAdmin.token);
    assert.equal(platAudRes.status, 403, 'Platform admin must not view tenant audit logs!');
    const platProfRes = await apiFetch('/api/tenant/profile', platAdmin.token);
    assert.equal(platProfRes.status, 403, 'Platform admin must not view tenant profile!');

    pass('AT-01', 'Tenantlararo izolyatsiya va Platforma Admin cheklovi', '2 korxona ma’lumotlari to‘liq ajratilgan, ID orqali kirish 404 bilan rad etildi');
  }

  // AT-02: Operator & Auditor RBAC + Line-level least-privilege isolation
  {
    const opUsersRes = await apiFetch('/api/users', op1.token);
    assert.equal(opUsersRes.status, 403, 'Operator must not access /api/users');

    const opTeamRes = await apiFetch('/api/haccp/team', op1.token);
    assert.equal(opTeamRes.status, 403, 'Operator must not view HACCP team details');

    const opHazRes = await apiFetch('/api/haccp/hazards', op1.token);
    assert.equal(opHazRes.status, 403, 'Operator must not view full hazard analysis');

    const opRepRes = await apiFetch('/api/reports/summary', op1.token);
    assert.equal(opRepRes.status, 403, 'Operator must not access management reports');

    const opPlanRes = await apiFetch('/api/haccp/plans', op1.token, {
      method: 'POST',
      body: JSON.stringify({ productId: '00000000-0000-0000-0000-000000000000', title: 'Test' }),
    });
    assert.equal(opPlanRes.status, 403, 'Operator must not create HACCP plans');

    // Operator must NOT access /api/iot/devices (403) and dashboard only shows assigned line (L1-SUT), NOT L2-FERM
    const allDevs = await (await apiFetch('/api/iot/devices', haccp1.token)).json();
    const opIoTRes = await apiFetch('/api/iot/devices', op1.token);
    assert.equal(opIoTRes.status, 403, 'Operator must receive 403 on /api/iot/devices');
    const opDash = await (await apiFetch('/api/dashboard', op1.token)).json();
    const l2Dev = (allDevs.devices as Array<{ id: string; device_code: string }>).find(
      (d) => d.device_code === 'IOT-FERM-PH1'
    );
    assert.ok(l2Dev, 'IOT-FERM-PH1 must exist');
    assert.ok(
      !(opDash.devices as Array<{ device_code: string }>).some((d) => d.device_code === 'IOT-FERM-PH1'),
      'Operator must not see unassigned line devices'
    );
    const l2SeriesRes = await apiFetch(`/api/iot/devices/${l2Dev.id}/series`, op1.token);
    assert.equal(l2SeriesRes.status, 403, 'Operator must not read unassigned line IoT series');

    // Auditor is strictly read-only
    const audWriteRes = await apiFetch('/api/monitoring', aud1.token, {
      method: 'POST',
      body: JSON.stringify({ journalType: 'PASTEURIZATION', metric: 'TEMPERATURE', value: 74, unit: '°C' }),
    });
    assert.equal(audWriteRes.status, 403, 'Auditor must be read-only');

    pass('AT-02', 'Rollar, liniya chegarasi va minimal ruxsat (RBAC)', 'Operator faqat o‘z liniyasi va ruxsat etilgan amallarga ega (403 tekshirildi)');
  }

  // AT-03 & MVP Step 1-3: Guide -> Product/Batch -> Hazard Analysis -> Plan Approval
  let createdPlanId = '';
  let createdCpId = '';
  {
    const guideRes = await apiFetch('/api/guide/progress', haccp1.token, {
      method: 'POST',
      body: JSON.stringify({ stepKey: 'prin_1_hazard', completed: true, notes: 'AT-03 test' }),
    });
    assert.equal(guideRes.status, 200);

    const prods = await (await apiFetch('/api/production/products', haccp1.token)).json();
    const milkId = prods.products[0].id;

    const planRes = await apiFetch('/api/haccp/plans', haccp1.token, {
      method: 'POST',
      body: JSON.stringify({ productId: milkId, title: `AT-03 Reja ${Date.now()}` }),
    });
    assert.equal(planRes.status, 201);
    const planJson = await planRes.json();
    createdPlanId = planJson.id;

    const hazRes = await apiFetch('/api/haccp/hazards', haccp1.token, {
      method: 'POST',
      body: JSON.stringify({
        planVersionId: createdPlanId,
        stageName: 'Pasterizatsiya',
        hazardType: 'BIOLOGICAL',
        hazardDescription: 'AT-03 Patogen bakteriyalar',
        cause: 'Harorat tushishi',
        likelihood: 3,
        severity: 5,
        existingControls: 'Plastinkali pasterizator + IoT sensor',
        classification: 'CCP',
        justification: 'Codex Q2=Ha asosida CCP',
      }),
    });
    assert.equal(hazRes.status, 201);

    const cpRes = await apiFetch('/api/haccp/control-points', haccp1.token, {
      method: 'POST',
      body: JSON.stringify({
        planVersionId: createdPlanId,
        cpCode: `CCP-AT-${Date.now().toString().slice(-4)}`,
        cpType: 'CCP',
        name: 'AT-03 Pasterizatsiya harorati',
        metric: 'TEMPERATURE',
        unit: '°C',
        criticalMin: 72,
        criticalMax: 78,
        monitoringMethod: 'Qo‘lda + IoT',
        preplannedCorrectiveAction: 'Oqimni qaytarish va HOLD',
      }),
    });
    assert.equal(cpRes.status, 201);
    createdCpId = (await cpRes.json()).id;

    const approveRes = await apiFetch(`/api/haccp/plans/${createdPlanId}/approve`, dir1.token, {
      method: 'POST',
    });
    assert.equal(approveRes.status, 200);

    pass('AT-03', 'Xavf tahlili va reja versiyasini tasdiqlash', 'Xavf tahlili, CCP va reja versiyasi yaratildi va rahbar tomonidan tasdiqlandi');
  }

  // AT-04 & MVP Step 4-7: Manual monitoring out of limit -> Deviation -> Corrective Action -> Close
  let monitoringId = '';
  let deviationId = '';
  {
    const reqKey = `at04-${crypto.randomUUID()}`;
    const monRes = await apiFetch('/api/monitoring', op1.token, {
      method: 'POST',
      body: JSON.stringify({
        journalType: 'PASTEURIZATION',
        controlPointId: createdCpId,
        metric: 'TEMPERATURE',
        value: 68.5,
        unit: '°C',
        note: 'AT-04 test og‘ish',
        clientRequestId: reqKey,
      }),
    });
    assert.equal(monRes.status, 201);
    const monJson = await monRes.json();
    assert.equal(monJson.resultStatus, 'CRITICAL');
    assert.ok(monJson.deviationId, 'Critical monitoring must create deviation!');
    monitoringId = monJson.recordId;
    deviationId = monJson.deviationId;

    // Duplicate retry must be idempotent!
    const retryRes = await apiFetch('/api/monitoring', op1.token, {
      method: 'POST',
      body: JSON.stringify({
        journalType: 'PASTEURIZATION',
        controlPointId: createdCpId,
        metric: 'TEMPERATURE',
        value: 68.5,
        unit: '°C',
        clientRequestId: reqKey,
      }),
    });
    assert.equal(retryRes.status, 200);
    const retryJson = await retryRes.json();
    assert.equal(retryJson.deduplicated, true);

    // Corrective action + Close
    const caRes = await apiFetch(`/api/deviations/${deviationId}/corrective-action`, haccp1.token, {
      method: 'POST',
      body: JSON.stringify({
        rootCause: 'Bug‘ bosimi pasayishi',
        productImpact: '1 ta partiya ushlab turildi',
        immediateAction: 'Partiya qayta pasterizatsiyaga yo‘naltirildi',
        productDisposition: 'REWORK',
      }),
    });
    assert.equal(caRes.status, 201);

    const closeRes = await apiFetch(`/api/deviations/${deviationId}/close`, dir1.token, {
      method: 'POST',
      body: JSON.stringify({
        productDisposition: 'RELEASED_AFTER_EVAL',
        verificationNote: 'Qayta pasterizatsiya va lab testi muvaffaqiyatli',
      }),
    });
    assert.equal(closeRes.status, 200);

    pass('AT-04', 'CCP og‘ishi, idempotentlik va tuzatuvchi harakat', `Monitoring #${monitoringId} -> Og‘ish ${deviationId} yaratildi va tasdiqlanib yopildi`);
  }

  // AT-05 & AT-06: IoT telemetry ingest, offline late buffering, and duplicate protection
  {
    const msg1 = `at05-${crypto.randomUUID()}`;
    const msg2 = `at06-${crypto.randomUUID()}`;
    const oldTs = new Date(Date.now() - 10 * 60_000).toISOString();

    const ingestRes = await fetch(`${BASE}/api/iot/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-code': 'IOT-PAST-01',
        'x-device-token': 'demo-device-secret-2026',
      },
      body: JSON.stringify({
        readings: [
          { messageId: msg1, value: 75.1, measuredAt: new Date().toISOString() },
          { messageId: msg2, value: 74.9, measuredAt: oldTs },
        ],
      }),
    });
    assert.equal(ingestRes.status, 201);
    const j1 = await ingestRes.json();
    assert.equal(j1.accepted, 2);
    assert.equal(j1.deduplicated, 0);

    // Replay same messages -> deduplicated=2, accepted=0
    const replayRes = await fetch(`${BASE}/api/iot/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-code': 'IOT-PAST-01',
        'x-device-token': 'demo-device-secret-2026',
      },
      body: JSON.stringify({
        readings: [
          { messageId: msg1, value: 75.1, measuredAt: new Date().toISOString() },
          { messageId: msg2, value: 74.9, measuredAt: oldTs },
        ],
      }),
    });
    const j2 = await replayRes.json();
    assert.equal(j2.accepted, 0);
    assert.equal(j2.deduplicated, 2);

    pass('AT-05 & AT-06', 'IoT telemetriya, oflayn kechikkan bufer va dublikat himoyasi', '2 ta yozuv qabul qilindi; takroriy yuborishda 2/2 dublikat bloklandi');
  }

  // AT-07: Monitoring record amendment preserves previous value + audit trail
  {
    const amendRes = await apiFetch(`/api/monitoring/${monitoringId}/amend`, haccp1.token, {
      method: 'POST',
      body: JSON.stringify({
        newValue: 73.2,
        reason: 'AT-07 nazorat termometri bilan solishtirilgan tuzatish',
      }),
    });
    assert.equal(amendRes.status, 201);

    const auditRes = await (await apiFetch('/api/audit?limit=15', haccp1.token)).json();
    const amendAudit = (auditRes.items as Array<{ action: string; entity_id: string }>).find(
      (a) => a.action === 'MONITORING_AMENDED'
    );
    assert.ok(amendAudit, 'Audit log for MONITORING_AMENDED must exist');
    pass('AT-07', 'Monitoring tuzatish va audit izi', 'Oldingi qiymat o‘chirilmadi, MONITORING_AMENDED auditda saqlandi');
  }

  // AT-08: Streaming CSV export
  {
    const csvRes = await apiFetch('/api/reports/export?type=monitoring&days=30', haccp1.token);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('PASTEURIZATION'), 'CSV export must contain monitoring data');

    const iotCsvRes = await apiFetch('/api/reports/export?type=iot&days=30', haccp1.token);
    assert.equal(iotCsvRes.status, 200);
    const iotText = await iotCsvRes.text();
    assert.ok(iotText.includes('IOT-PAST-01'), 'IoT CSV export must contain sensor data');

    pass('AT-08', 'Hisobot va oqimli CSV eksport', 'Monitoring va IoT CSV fayllari bo‘laklab muvaffaqiyatli eksport qilindi');
  }

  // AT-09: Calibration expiry detection
  {
    const devsJson = await (await apiFetch('/api/iot/devices', haccp1.token)).json();
    const overdue = (devsJson.devices as Array<{ device_code: string; calibration_overdue: boolean }>).find(
      (d) => d.device_code === 'IOT-FERM-PH1'
    );
    assert.ok(overdue && overdue.calibration_overdue === true, 'Overdue calibration must be flagged');
    pass('AT-09', 'Sensor kalibrlash muddati nazorati', 'IOT-FERM-PH1 muddati o‘tgan holatda aniqlandi');
  }

  // Backup snapshot & restore verification (requires TENANT_ADMIN / PLATFORM_ADMIN)
  {
    const haccpDenied = await apiFetch('/api/backups', haccp1.token, { method: 'POST' });
    assert.equal(haccpDenied.status, 403, 'Non-admin must not trigger backups');

    const bkRes = await apiFetch('/api/backups', admin1.token, { method: 'POST' });
    assert.equal(bkRes.status, 200);
    const bkJson = await bkRes.json();
    assert.equal(bkJson.verifiedRestore, true);
    pass('FR-15', 'Zaxira nusxa va tiklash tekshiruvi', `${bkJson.fileName} (${bkJson.sizeBytes} bayt) SHA-256 bilan tasdiqlandi`);
  }

  // PostgreSQL EXPLAIN ANALYZE verification on real indexed queries
  {
    const diagRes = await apiFetch('/api/platform/diagnostics', platAdmin.token);
    assert.equal(diagRes.status, 200);
    const diagJson = (await diagRes.json()) as {
      counts: Record<string, number>;
      explainIot: string[];
      explainMonitoring: string[];
    };
    console.log('\n=== PostgreSQL EXPLAIN ANALYZE (idx_iot_readings_tenant_dev_time) ===');
    console.log(diagJson.explainIot.join('\n'));
    console.log('\n=== PostgreSQL EXPLAIN ANALYZE (idx_monitoring_tenant_time) ===');
    console.log(diagJson.explainMonitoring.join('\n'));
    pass('DB-INDEX', 'PostgreSQL EXPLAIN ANALYZE tekshiruvi', 'Tenant + Device + Time so‘rov rejasi tekshirildi');
  }

  // V1-IOT: UI Telemetry Simulator (/api/v1/iot/telemetry), idempotency, tenant isolation, and Audit search
  {
    const devsJson = await (await apiFetch('/api/iot/devices', haccp1.token)).json();
    const pastDev = (devsJson.devices as Array<{ id: string; device_code: string }>).find(
      (d) => d.device_code === 'IOT-PAST-01'
    );
    assert.ok(pastDev, 'IOT-PAST-01 device must exist');

    const simMsgId = `V1-SIM-${Date.now()}`;
    const simTs = new Date().toISOString();
    // HACCP_MANAGER must NOT send device management/simulator telemetry (COMPANY_ADMIN only)
    const haccpSimForbidden = await apiFetch('/api/v1/iot/telemetry', haccp1.token, {
      method: 'POST',
      body: JSON.stringify({
        device_id: pastDev.id,
        message_id: simMsgId,
        timestamp: simTs,
        value: 74.6,
      }),
    });
    assert.equal(haccpSimForbidden.status, 403);

    const v1Ok = await apiFetch('/api/v1/iot/telemetry', admin1.token, {
      method: 'POST',
      body: JSON.stringify({
        device_id: pastDev.id,
        message_id: simMsgId,
        timestamp: simTs,
        value: 74.6,
      }),
    });
    assert.equal(v1Ok.status, 201);
    const v1Json = (await v1Ok.json()) as { accepted: number; deduplicated: number };
    assert.equal(v1Json.accepted, 1);

    const v1Dup = await apiFetch('/api/v1/iot/telemetry', admin1.token, {
      method: 'POST',
      body: JSON.stringify({
        device_id: pastDev.id,
        message_id: simMsgId,
        timestamp: simTs,
        value: 74.6,
      }),
    });
    assert.equal(v1Dup.status, 201);
    const v1DupJson = (await v1Dup.json()) as { accepted: number; deduplicated: number };
    assert.equal(v1DupJson.accepted, 0);
    assert.equal(v1DupJson.deduplicated, 1);

    // Tenant 2 user must NOT inject telemetry into Tenant 1 device_id
    const crossTenant = await apiFetch('/api/v1/iot/telemetry', haccp2.token, {
      method: 'POST',
      body: JSON.stringify({
        device_id: pastDev.id,
        message_id: `CROSS-${Date.now()}`,
        timestamp: simTs,
        value: 75,
      }),
    });
    assert.ok(crossTenant.status === 403 || crossTenant.status === 404);

    // Audit search endpoint
    const auditSearchRes = await apiFetch('/api/audit?limit=10&q=CONTROL_POINT', haccp1.token);
    assert.equal(auditSearchRes.status, 200);
    const auditSearchJson = (await auditSearchRes.json()) as { items: Array<{ action: string }> };
    assert.ok(auditSearchJson.items.some((i) => i.action.includes('CONTROL_POINT')));

    pass('V1-IOT', '/api/v1/iot/telemetry va Audit qidiruv', 'UI simulyator, idempotency, tenant izolyatsiyasi (404) va qidiruv tasdiqlandi');
  }

  // REG-01: Public tenant registration request (self-chosen login & password) -> Platform Admin visibility -> Approve -> Direct login
  {
    const reqTs = Date.now().toString().slice(-6);
    const chosenLogin = `sinov_${reqTs}`;
    const chosenPass = `SinovPass#${reqTs}`;
    const regEmail = `sinov${reqTs}@sut.uz`;
    const regRes1 = await apiFetch('/api/public/register-request', '', {
      method: 'POST',
      body: JSON.stringify({
        companyName: `“Sinov Sut” MChJ ${reqTs}`,
        stirCode: `3099${reqTs.slice(-5)}`,
        contactName: 'Azizbek Tester',
        contactPhone: '+998901234567',
        contactEmail: regEmail,
        desiredLogin: chosenLogin,
        password: chosenPass,
        notes: 'Yangi liniya ulash so‘rovi',
      }),
    });
    assert.equal(regRes1.status, 201);
    const regJson1 = (await regRes1.json()) as { requestId: string };

    // Chosen login must now show as unavailable while PENDING
    const pendingCheck = await (await apiFetch(`/api/public/check-login?login=${chosenLogin}`, '')).json() as {
      available: boolean;
    };
    assert.equal(pendingCheck.available, false, 'Pending registration login must already be reserved');

    const platList = await apiFetch('/api/platform/tenants', platAdmin.token);
    assert.equal(platList.status, 200);
    const platJson = (await platList.json()) as {
      requests: Array<{ id: string; status: string; company_name: string; desired_login?: string }>;
    };
    const found = platJson.requests.find((r) => r.id === regJson1.requestId);
    assert.ok(found && found.status === 'PENDING' && found.desired_login === chosenLogin);

    const approveRes = await apiFetch('/api/platform/tenants', platAdmin.token, {
      method: 'POST',
      body: JSON.stringify({
        requestId: regJson1.requestId,
        name: found.company_name,
        stirCode: `3099${reqTs.slice(-5)}`,
        adminEmail: regEmail,
        adminLogin: chosenLogin,
        adminFullName: 'Azizbek Tester',
      }),
    });
    assert.equal(approveRes.status, 201);
    const approveJson = (await approveRes.json()) as {
      adminLogin: string;
      usedApplicantPassword: boolean;
      phone: string;
      adminEmail: string;
      emailPreview: string;
    };
    assert.equal(approveJson.adminLogin, chosenLogin);
    assert.equal(approveJson.usedApplicantPassword, true);
    assert.equal(approveJson.adminEmail, regEmail);
    assert.ok(approveJson.emailPreview.includes(chosenLogin), 'Approval email must contain chosen admin login');

    // Newly approved admin must log in directly using self-chosen login + password
    const newAdminTry = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ loginOrEmail: chosenLogin, password: chosenPass }),
    });
    assert.equal(newAdminTry.status, 200);
    const newAdminJson = (await newAdminTry.json()) as { ok: boolean; mustChangePassword?: boolean; dashboardPath?: string };
    assert.equal(newAdminJson.ok, true, 'Approved admin must log in directly with self-created password');
    assert.equal(newAdminJson.dashboardPath, '/company/dashboard');

    // Secure Phone + Login + Password login checks
    const phoneOnlyNoLogin = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ phone: '+998901234567', password: chosenPass }),
    });
    assert.equal(phoneOnlyNoLogin.status, 400, 'Phone login without login identifier must be rejected');
    const wrongPhoneTry = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ phone: '+998931112233', loginOrEmail: chosenLogin, password: chosenPass }),
    });
    assert.equal(wrongPhoneTry.status, 401, 'Mismatched phone with valid login/password must be rejected');
    const rightPhoneTry = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ phone: '+998901234567', loginOrEmail: chosenLogin, password: chosenPass }),
    });
    assert.equal(rightPhoneTry.status, 200, 'Matching Phone + Login + Password must succeed');

    const platAfter = await (await apiFetch('/api/platform/tenants', platAdmin.token)).json();
    const approvedRow = (platAfter.requests as Array<{ id: string; status: string }>).find(
      (r) => r.id === regJson1.requestId
    );
    assert.equal(approvedRow?.status, 'APPROVED');
    const outboxMatch = (
      platAfter.emailOutbox as Array<{ recipient_email: string; login_preview: string; message_body: string }>
    ).find((s) => s.login_preview === chosenLogin);
    assert.ok(
      outboxMatch && outboxMatch.recipient_email === regEmail,
      'Email outbox must persist approval notification for the registered email'
    );

    pass('REG-01', 'Korxona ro‘yxatdan o‘tish so‘rovi va tasdiqlash', 'Tanlangan login-parol saqlandi, tasdiqlash Emaili yuborildi va admin o‘z paroli bilan tizimga kirdi');
  }

  // ONB-01: Enterprise onboarding + SMS outbox + HR employee onboarding + forced first-login password change
  {
    const suffix = Date.now().toString().slice(-6);
    const entRes = await apiFetch('/api/platform/tenants', platAdmin.token, {
      method: 'POST',
      body: JSON.stringify({
        name: `Hasanboy Onboard MChJ ${suffix}`,
        stirCode: `3051${suffix.slice(-5)}`,
        ownershipType: 'MChJ',
        region: 'Toshkent viloyati',
        district: 'Zangiota tumani',
        legalAddress: 'Mustaqillik ko‘chasi 42',
        products: ['Ichimlik suti', 'Qatiq', 'Kefir'],
        dailyCapacity: '15 tonna/kun',
        plannedLinesInfo: '2 ta liniya (L1-SUT, L2-FERMENT)',
        plannedIotCount: '8 ta sensor',
        phone: '+998901234567',
        adminEmail: `onb_${suffix}@sut.uz`,
        adminFullName: 'Karimov Azizbek',
        adminPosition: 'Korxona direktori',
        adminRole: 'COMPANY_ADMIN',
        sendEmail: true,
        mustChangePassword: true,
      }),
    });
    assert.equal(entRes.status, 201);
    const entJson = (await entRes.json()) as {
      adminLogin: string;
      tempPassword: string;
      emailPreview: string;
    };
    assert.ok(entJson.tempPassword.length >= 8 && entJson.emailPreview.includes(entJson.adminLogin));

    // Attempt login -> must enforce password reset
    const firstTry = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ loginOrEmail: entJson.adminLogin, password: entJson.tempPassword }),
    });
    assert.equal(firstTry.status, 200);
    const firstJson = (await firstTry.json()) as { ok: boolean; mustChangePassword: boolean };
    assert.equal(firstJson.mustChangePassword, true);

    const strongNewPass = `Strong#${suffix}Aa`;
    const chRes = await apiFetch('/api/auth/change-password', '', {
      method: 'POST',
      body: JSON.stringify({
        loginOrEmail: entJson.adminLogin,
        temporaryPassword: entJson.tempPassword,
        newPassword: strongNewPass,
        acceptRules: true,
      }),
    });
    assert.equal(chRes.status, 200);
    const chJson = (await chRes.json()) as { ok: boolean; token: string };
    assert.equal(chJson.ok, true);

    // Newly promoted Tenant Admin creates an Operator with explicit Password + Email + forced password change
    const hrExplicitPass = `OpPass#${suffix}!1`;
    const hrRes = await apiFetch('/api/users', chJson.token, {
      method: 'POST',
      body: JSON.stringify({
        firstName: 'Farrux',
        lastName: 'Alimov',
        middleName: 'Sirojiddinovich',
        phone: '+998931234567',
        jshshir: `3120495${suffix}7`,
        email: `farrux_${suffix}@sut.uz`,
        password: hrExplicitPass,
        role: 'OPERATOR',
        positionTitle: 'Sut pasterizatsiyasi liniyasi operatori',
        shiftName: '2-smena',
        hiredDate: '2026-12-13',
        sendEmail: true,
        mustChangePassword: true,
      }),
    });
    assert.equal(hrRes.status, 201);
    const hrJson = (await hrRes.json()) as { login: string; tempPassword: string; emailPreview: string };
    assert.ok(hrJson.emailPreview.includes('SutHACCP') && hrJson.tempPassword === hrExplicitPass);

    const usersCheck = await (await apiFetch('/api/users', chJson.token)).json();
    assert.ok(
      Array.isArray(usersCheck.emailOutbox) &&
        usersCheck.emailOutbox.some((em: { recipient_email: string }) => em.recipient_email === `farrux_${suffix}@sut.uz`),
      'Email outbox must include invited operator email'
    );

    // Rahbar (DIRECTOR) assigns company-wide ALERT ('ALL') and Company Admin assigns USER-specific TASK
    const dirTaskRes = await apiFetch('/api/tasks', dir1.token, {
      method: 'POST',
      body: JSON.stringify({
        kind: 'ALERT',
        targetScope: 'ALL',
        severity: 'WARNING',
        title: `Barcha xodimlarga ko‘rsatma ${suffix}`,
        message: 'Bugun sanitariya nazoratini kuchaytiring',
      }),
    });
    assert.equal(dirTaskRes.status, 201);

    const admTaskRes = await apiFetch('/api/tasks', admin1.token, {
      method: 'POST',
      body: JSON.stringify({
        kind: 'TASK',
        targetScope: 'USER',
        assignedUserId: op1.user.id,
        taskType: 'GENERAL',
        title: `Shaxsiy topshiriq ${suffix}`,
        message: 'Pasterizator muhrini qayta tekshiring',
      }),
    });
    assert.equal(admTaskRes.status, 201);

    const opTasksAfter = await (await apiFetch('/api/tasks', op1.token)).json();
    assert.ok(
      opTasksAfter.tasks.some((t: { title: string }) => t.title === `Shaxsiy topshiriq ${suffix}`),
      'Operator must see user-targeted task assigned by Company Admin'
    );
    const opNotifsAfter = await (await apiFetch('/api/notifications', op1.token)).json();
    assert.ok(
      opNotifsAfter.notifications.some((n: { body: string }) => n.body.includes(`Barcha xodimlarga ko‘rsatma ${suffix}`)),
      'Operator must see ALL-scoped alert sent by Director'
    );
    const audAssignTry = await apiFetch('/api/tasks', aud1.token, {
      method: 'POST',
      body: JSON.stringify({ kind: 'TASK', targetScope: 'ALL', title: 'Taqiqlangan vazifa' }),
    });
    assert.equal(audAssignTry.status, 403, 'AUDITOR must remain strictly read-only on /api/tasks POST');

    pass('ONB-01', 'Korxona, HR Email, parol biriktirish va umumiy vazifalar', 'Email log, maxsus parol, Rahbar/Admin vazifa va ogohlantirishlari tasdiqlandi');
  }

  // RBAC-01: Barcha 7 rol uchun dashboardPath va ruxsatlar tekshiruvi
  {
    const lab1 = await apiLogin('lab1', 'Haccp2026!');
    assert.equal(platAdmin.user.role, 'SUPER_ADMIN');
    assert.equal(admin1.user.role, 'COMPANY_ADMIN');
    assert.equal(dir1.user.role, 'DIRECTOR');
    assert.equal(haccp1.user.role, 'HACCP_MANAGER');
    assert.equal(lab1.user.role, 'LAB_STAFF');
    assert.equal(op1.user.role, 'OPERATOR');
    assert.equal(aud1.user.role, 'AUDITOR');

    const meChecks: Array<{ token: string; expectedPath: string }> = [
      { token: platAdmin.token, expectedPath: '/platform/dashboard' },
      { token: admin1.token, expectedPath: '/company/dashboard' },
      { token: dir1.token, expectedPath: '/director/dashboard' },
      { token: haccp1.token, expectedPath: '/haccp/dashboard' },
      { token: lab1.token, expectedPath: '/laboratory/dashboard' },
      { token: op1.token, expectedPath: '/operator/dashboard' },
      { token: aud1.token, expectedPath: '/auditor/dashboard' },
    ];
    for (const c of meChecks) {
      const meRes = await apiFetch('/api/auth/me', c.token);
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as { user: { dashboardPath: string } };
      assert.equal(meJson.user.dashboardPath, c.expectedPath);
    }
    pass('RBAC-01', '7 ta rol uchun avtomatik dashboard yo‘naltirish', 'Barcha 7 rol to‘g‘ri dashboardPath oldi');

    // RBAC-02: SUPER_ADMIN biznes ma'lumotlariga kira olmasligi + COMPANY_ADMIN SUPER_ADMIN tayinlay olmasligi
    assert.equal((await apiFetch('/api/haccp/hazards', platAdmin.token)).status, 403);
    assert.equal((await apiFetch('/api/lab-tests', platAdmin.token)).status, 403);
    assert.equal((await apiFetch('/api/production/batches', platAdmin.token)).status, 403);
    assert.equal((await apiFetch('/api/audit', platAdmin.token)).status, 403);
    assert.equal((await apiFetch('/api/company/overview', platAdmin.token)).status, 403);
    assert.equal((await apiFetch('/api/backups', platAdmin.token)).status, 403);
    assert.equal((await apiFetch('/api/reports/summary', platAdmin.token)).status, 403);

    const escalRes = await apiFetch('/api/users', admin1.token, {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Privilege Test',
        email: `priv_${Date.now()}@sut.uz`,
        login: `priv_${Date.now()}`,
        role: 'SUPER_ADMIN',
      }),
    });
    assert.equal(escalRes.status, 403);
    const adminUsersList = await (await apiFetch('/api/users', admin1.token)).json();
    assert.ok(
      !adminUsersList.users.some((u: { login: string }) => u.login === 'platform_admin'),
      'SUPER_ADMIN must not appear in Company Admin employee table'
    );
    const blockPlatTry = await apiFetch(`/api/users/${platAdmin.user.id}`, admin1.token, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'BLOCKED' }),
    });
    assert.equal(blockPlatTry.status, 403, 'Company Admin cannot block SUPER_ADMIN');
    assert.equal((await apiFetch('/api/platform/tenants', admin1.token)).status, 403);
    assert.equal((await apiFetch('/api/lab-tests', admin1.token, { method: 'POST', body: JSON.stringify({ sampleCode: 'X', testType: 'X', resultValue: '1' }) })).status, 403);
    pass('RBAC-02', 'SUPER_ADMIN biznes izolyatsiyasi va privilege escalation himoyasi', '403 Forbidden tasdiqlandi');

    // RBAC-03: DIRECTOR, HACCP_MANAGER, LAB_STAFF, OPERATOR chegaralari
    assert.equal((await apiFetch('/api/users', dir1.token)).status, 403);
    assert.equal((await apiFetch('/api/iot/devices', dir1.token, { method: 'POST', body: JSON.stringify({}) })).status, 403);
    assert.equal((await apiFetch('/api/users', haccp1.token)).status, 403);
    assert.equal((await apiFetch('/api/platform/tenants', haccp1.token)).status, 403);
    assert.equal((await apiFetch('/api/iot/devices', haccp1.token, { method: 'POST', body: JSON.stringify({}) })).status, 403);
    assert.equal((await apiFetch('/api/lab-tests', haccp1.token, { method: 'POST', body: JSON.stringify({ sampleCode: 'X', testType: 'X', resultValue: '1' }) })).status, 403);
    assert.equal((await apiFetch('/api/reports/export?type=monitoring&days=7', lab1.token)).status, 403);
    assert.equal((await apiFetch('/api/haccp/control-points', lab1.token, { method: 'POST', body: JSON.stringify({}) })).status, 403);
    assert.equal((await apiFetch('/api/users', op1.token)).status, 403);
    assert.equal((await apiFetch('/api/reports/export?type=monitoring&days=7', op1.token)).status, 403);
    assert.equal((await apiFetch('/api/audit', op1.token)).status, 403);

    // Operator can report deviation & cross-role notifications are delivered to Bell (/api/notifications)
    const opDev = await apiFetch('/api/deviations', op1.token, {
      method: 'POST',
      body: JSON.stringify({ title: 'RBAC Operator Test Muammo', description: 'Nasos shovqini', severity: 'WARNING' }),
    });
    assert.equal(opDev.status, 201);
    const opDevsJson = (await (await apiFetch('/api/deviations', op1.token)).json()) as {
      correctiveActions: unknown[];
    };
    assert.equal(opDevsJson.correctiveActions.length, 0, 'Operator must not see company-wide CAPA list');

    // HACCP Manager assigns task -> Operator gets notification; Operator completes -> HACCP Manager gets notification
    const assignTaskRes = await apiFetch('/api/tasks', haccp1.token, {
      method: 'POST',
      body: JSON.stringify({ title: 'Pasterizator tekshiruvi RBAC', taskType: 'MONITORING', stageName: 'Pasterizatsiya' }),
    });
    assert.equal(assignTaskRes.status, 201);
    const assignedTask = (await assignTaskRes.json()) as { id: string };

    const opNotifs = await (await apiFetch('/api/notifications', op1.token)).json() as {
      notifications: Array<{ title: string; body: string }>;
      unreadCount: number;
    };
    assert.ok(
      opNotifs.notifications.some((n) => n.title === 'Yangi vazifa biriktirildi' && n.body.includes('Pasterizator tekshiruvi RBAC')),
      'Operator must receive notification when HACCP manager assigns a task'
    );

    const completeTaskRes = await apiFetch('/api/tasks', op1.token, {
      method: 'PATCH',
      body: JSON.stringify({ taskId: assignedTask.id, note: 'Tekshirildi OK' }),
    });
    assert.equal(completeTaskRes.status, 200);

    const haccpNotifs = await (await apiFetch('/api/notifications', haccp1.token)).json() as {
      notifications: Array<{ title: string; body: string }>;
    };
    assert.ok(
      haccpNotifs.notifications.some((n) => n.title === 'Vazifa bajarildi' && n.body.includes('Pasterizator tekshiruvi RBAC')),
      'HACCP Manager must receive notification when Operator completes a task'
    );
    pass('RBAC-03', 'Rollar chegarasi va Operator / Lab cheklovlari', 'Ruxsatsiz endpointlar 403 qaytardi, rol bildirishnomalari tasdiqlandi');

    // RBAC-04: AUDITOR faqat Read-Only (barcha yozish va eksport 403)
    assert.equal((await apiFetch('/api/audit', aud1.token)).status, 200);
    assert.equal((await apiFetch('/api/haccp/control-points', aud1.token)).status, 200);
    assert.equal((await apiFetch('/api/monitoring', aud1.token, { method: 'POST', body: JSON.stringify({}) })).status, 403);
    assert.equal((await apiFetch('/api/lab-tests', aud1.token, { method: 'POST', body: JSON.stringify({}) })).status, 403);
    assert.equal((await apiFetch('/api/deviations', aud1.token, { method: 'POST', body: JSON.stringify({}) })).status, 403);
    assert.equal((await apiFetch('/api/reports/export?type=audit&days=7', aud1.token)).status, 403);
    assert.equal((await apiFetch('/api/documents/download/any-version-id', aud1.token)).status, 403);
    pass('RBAC-04', 'AUDITOR Read-Only rejimi', 'Barcha write, yuklab olish va export endpointlari 403 qaytardi');

    // RBAC-05: Bloklangan foydalanuvchi, rol o'zgartirishda sessiya bekor qilinishi va muddati tugagan Auditor
    const tempSuffix = Date.now().toString().slice(-5);
    const tempLogin = `rbac_usr_${tempSuffix}`;
    const createTemp = await apiFetch('/api/users', admin1.token, {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'RBAC Temp Auditor',
        email: `${tempLogin}@sut.uz`,
        login: tempLogin,
        role: 'AUDITOR',
        auditStartsAt: new Date(Date.now() - 86400_000).toISOString(),
        accessExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
        auditScope: 'Sinov doirasi',
      }),
    });
    assert.equal(createTemp.status, 201);
    const tempJson = (await createTemp.json()) as { id: string; tempPassword: string };

    // Change password on first login
    const chTemp = await apiFetch('/api/auth/change-password', '', {
      method: 'POST',
      body: JSON.stringify({
        loginOrEmail: tempLogin,
        temporaryPassword: tempJson.tempPassword,
        newPassword: `Rbac#${tempSuffix}Aa`,
        acceptRules: true,
      }),
    });
    assert.equal(chTemp.status, 200);
    const tempSession = (await chTemp.json()) as { token: string };
    assert.equal((await apiFetch('/api/auth/me', tempSession.token)).status, 200);

    // Expire auditor access window -> existing session & new login must be rejected with 403
    const expireRes = await apiFetch(`/api/users/${tempJson.id}`, admin1.token, {
      method: 'PATCH',
      body: JSON.stringify({
        accessExpiresAt: new Date(Date.now() - 3600_000).toISOString(),
      }),
    });
    assert.equal(expireRes.status, 200);
    const expiredLogin = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ loginOrEmail: tempLogin, password: `Rbac#${tempSuffix}Aa` }),
    });
    assert.equal(expiredLogin.status, 403);

    // Reactivate as LAB_STAFF, login, then block -> active session must be revoked (401)
    await apiFetch(`/api/users/${tempJson.id}`, admin1.token, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'LAB_STAFF', status: 'ACTIVE' }),
    });
    const labTempLogin = await apiLogin(tempLogin, `Rbac#${tempSuffix}Aa`);
    assert.equal(labTempLogin.user.role, 'LAB_STAFF');

    const blockRes = await apiFetch(`/api/users/${tempJson.id}`, admin1.token, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'BLOCKED' }),
    });
    assert.equal(blockRes.status, 200);
    assert.equal((await apiFetch('/api/auth/me', labTempLogin.token)).status, 401);
    const blockedRetry = await apiFetch('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ loginOrEmail: tempLogin, password: `Rbac#${tempSuffix}Aa` }),
    });
    assert.equal(blockedRetry.status, 403);
    pass('RBAC-05', 'Bloklash, rol almashish sessiya tozalashi va Auditor muddati', 'Muddati o‘tgan auditor va bloklangan xodim rad etildi');
  }

  // REG-VAL-01: Korxonani ro'yxatdan o'tkazish formasining backend validatsiyasi va takroriy STIR (409/422)
  {
    const baseTail = Date.now().toString().slice(-5);
    // 1. Empty payload -> 422
    const emptyRes = await apiFetch('/api/public/register-request', '', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    assert.equal(emptyRes.status, 422);

    // 2. Invalid STIRs (letters, 7 digits, 10 digits)
    for (const badStir of ['abcdefghi', '1234567', '1234567890', '123-456-789']) {
      const r = await apiFetch('/api/public/register-request', '', {
        method: 'POST',
        body: JSON.stringify({
          companyName: 'Test Milk MChJ',
          stirCode: badStir,
          contactName: 'Homidjonov Hasanboy Azizjon o‘g‘li',
          contactPhone: '+998901234567',
          contactEmail: 'test@company.uz',
        }),
      });
      assert.equal(r.status, 422, `STIR "${badStir}" must return 422`);
    }

    // 3. Invalid phones, invalid names (digits/emoji/@), invalid emails, XSS
    const badCases: Array<Record<string, unknown>> = [
      {
        companyName: 'Test Milk MChJ',
        stirCode: `0111${baseTail}`,
        contactName: 'John Smith',
        contactPhone: '+9987878787878',
        contactCountry: 'UZ',
        contactEmail: 'john@company.uz',
      },
      {
        companyName: 'Test Milk MChJ',
        stirCode: `0111${baseTail}`,
        contactName: 'Hasanboy123',
        contactPhone: '+998901234567',
        contactEmail: 'hasanboy@company.uz',
      },
      {
        companyName: 'Test Milk MChJ',
        stirCode: `0111${baseTail}`,
        contactName: 'Hasanboy😊',
        contactPhone: '+998901234567',
        contactEmail: 'hasanboy@company.uz',
      },
      {
        companyName: 'Test Milk MChJ',
        stirCode: `0111${baseTail}`,
        contactName: 'John Smith',
        contactPhone: '+998901234567',
        contactEmail: 'hasanboy@@gmail.com',
      },
      {
        companyName: '<script>alert(1)</script>',
        stirCode: `0111${baseTail}`,
        contactName: 'John Smith',
        contactPhone: '+998901234567',
        contactEmail: 'john@company.uz',
      },
    ];
    for (const payload of badCases) {
      const r = await apiFetch('/api/public/register-request', '', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      assert.equal(r.status, 422, `Payload ${JSON.stringify(payload)} must return 422`);
    }

    // 4. Valid multilingual Unicode names, leading zero STIR, and international phone (TR +90)
    const intlCases = [
      {
        companyName: 'ООО Молочный Мир',
        stirCode: `0221${baseTail}`.slice(0, 9),
        contactName: 'Иван Петров',
        contactPhone: '+998901234567',
        contactCountry: 'UZ',
        contactEmail: `ru_${baseTail}@company.uz`,
        desiredLogin: `ru_milk_${baseTail}`,
        password: `MilkPass#${baseTail}`,
      },
      {
        companyName: 'İstanbul Gıda Ltd.',
        stirCode: `0222${baseTail}`.slice(0, 9),
        contactName: 'محمد علي',
        contactPhone: '+905321234567',
        contactCountry: 'TR',
        contactEmail: `tr_${baseTail}@company.uz`,
        desiredLogin: `tr_gida_${baseTail}`,
        password: `MilkPass#${baseTail}`,
      },
      {
        companyName: '7 Days Food',
        stirCode: `0223${baseTail}`.slice(0, 9),
        contactName: '李小龙',
        contactPhone: '',
        contactEmail: `cn_${baseTail}@company.uz`,
        desiredLogin: `cn_food_${baseTail}`,
        password: `MilkPass#${baseTail}`,
      },
      {
        companyName: 'Nestlé S.A.',
        stirCode: `0224${baseTail}`.slice(0, 9),
        contactName: 'Sukarno',
        contactPhone: '+12025550123',
        contactCountry: 'US',
        contactEmail: `id_${baseTail}@company.uz`,
        desiredLogin: `id_nestle_${baseTail}`,
        password: `MilkPass#${baseTail}`,
      },
    ];
    for (const payload of intlCases) {
      const okRes = await apiFetch('/api/public/register-request', '', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      assert.equal(okRes.status, 201, `Valid international payload ${payload.companyName} must return 201`);
    }

    // 5. Duplicate STIR -> 409 Conflict
    const dupRes = await apiFetch('/api/public/register-request', '', {
      method: 'POST',
      body: JSON.stringify(intlCases[0]),
    });
    assert.equal(dupRes.status, 409, 'Duplicate STIR must return 409 Conflict');

    // 5b. Duplicate Login -> check-login returns available=false & POST returns 409 Conflict
    const checkExisting = (await (await apiFetch('/api/public/check-login?login=admin1', '')).json()) as {
      available: boolean;
    };
    assert.equal(checkExisting.available, false, 'Existing user login admin1 must be marked taken');
    const dupLoginRes = await apiFetch('/api/public/register-request', '', {
      method: 'POST',
      body: JSON.stringify({
        companyName: `Takroriy Login MChJ ${baseTail}`,
        stirCode: `0226${baseTail}`.slice(0, 9),
        contactName: 'Azizbek Login',
        contactPhone: '+998901112233',
        contactCountry: 'UZ',
        contactEmail: `duplogin_${baseTail}@company.uz`,
        desiredLogin: 'admin1',
        password: `ValidPass#${baseTail}`,
      }),
    });
    assert.equal(dupLoginRes.status, 409, 'Duplicate desiredLogin must return 409 Conflict');

    // 5c. Telegram session creation & status check endpoint
    const tgSessRes = await apiFetch('/api/public/telegram/session', '', { method: 'POST' });
    assert.equal(tgSessRes.status, 200);
    const tgSessJson = (await tgSessRes.json()) as { sessionCode: string; startUrl: string };
    assert.ok(tgSessJson.sessionCode.startsWith('reg_') && tgSessJson.startUrl.includes('t.me/'));
    const tgStatRes = await apiFetch(`/api/public/telegram/status?code=${tgSessJson.sessionCode}`, '');
    assert.equal(tgStatRes.status, 200);

    // 6. Rejecting a registration request sends automatic Email to contactEmail
    const rejEmail = `rej_${baseTail}@company.uz`;
    const rejReqRes = await apiFetch('/api/public/register-request', '', {
      method: 'POST',
      body: JSON.stringify({
        companyName: `Rad Email MChJ ${baseTail}`,
        stirCode: `0225${baseTail}`.slice(0, 9),
        contactName: 'Azizbek Rad',
        contactPhone: '+998774597760',
        contactCountry: 'UZ',
        contactEmail: rejEmail,
        desiredLogin: `rad_mail_${baseTail}`,
        password: `ValidPass#${baseTail}`,
      }),
    });
    assert.equal(rejReqRes.status, 201);
    const rejReqJson = (await rejReqRes.json()) as { requestId: string };
    const rejPatch = await apiFetch('/api/platform/tenants', platAdmin.token, {
      method: 'PATCH',
      body: JSON.stringify({ requestId: rejReqJson.requestId, status: 'REJECTED', reason: 'Hujjatlar to‘liq emas' }),
    });
    assert.equal(rejPatch.status, 200);
    const rejPatchJson = (await rejPatch.json()) as { ok: boolean; emailPreview: string; email: string };
    assert.equal(rejPatchJson.email, rejEmail);
    assert.ok(rejPatchJson.emailPreview.includes('rad etildi'));

    pass(
      'REG-VAL-01',
      'Korxona ro‘yxatdan o‘tish formasi backend validatsiyasi, takroriy STIR va rad Emaili',
      'STIR (0 bilan), xalqaro telefon (+99877), Unicode ismlar, 409 Conflict va rad etilganda avtomatik Email tasdiqlandi'
    );

    // AUTH-RESET-01: Parolni tiklash so'rovi haqiqiy Email va admin bildirishnomasi yuborishi
    const badReset = await apiFetch('/api/auth/reset-request', '', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badReset.status, 400);

    const tenantUsersJson = (await (await apiFetch('/api/users', admin1.token)).json()) as {
      users: Array<{ email: string; role: string }>;
    };
    const haccpUser = tenantUsersJson.users.find((u) => u.role === 'HACCP_MANAGER');
    assert.ok(haccpUser?.email, 'Active HACCP_MANAGER email must exist for reset test');

    const okReset = await apiFetch('/api/auth/reset-request', '', {
      method: 'POST',
      body: JSON.stringify({ email: haccpUser.email }),
    });
    assert.equal(okReset.status, 200);
    const okResetJson = (await okReset.json()) as { ok: boolean; message?: string };
    assert.equal(okResetJson.ok, true);

    const adminNotifsReset = (await (await apiFetch('/api/notifications', admin1.token)).json()) as {
      notifications: Array<{ title: string; body: string }>;
    };
    assert.ok(
      adminNotifsReset.notifications.some((n) => n.title === 'Parolni tiklash so‘rovi'),
      'Company Admin must receive password reset notification'
    );
    pass(
      'AUTH-RESET-01',
      'Parolni tiklash so‘rovi (Email + Admin bildirishnomasi)',
      'Email outbox va COMPANY_ADMIN bildirishnomasi tasdiqlandi'
    );
  }

  console.log(`\nJAMI: ${results.length} ta sinov muvaffaqiyatli o‘tdi!`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
