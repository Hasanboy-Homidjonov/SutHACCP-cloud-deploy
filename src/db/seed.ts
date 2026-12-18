import { dbQuery, withTransaction, closeDb } from './client';
import { hashPassword, sha256Hex } from '@/modules/auth/password';
import { runMigrations } from './migrate';

async function seedIfEmpty() {
  await runMigrations();

  const existing = await dbQuery<{ count: string }>('SELECT COUNT(*)::text AS count FROM tenants');
  if (Number(existing.rows[0].count) > 0) {
    console.log('Demo ma’lumotlar allaqachon mavjud. O‘tkazib yuborildi.');
    return;
  }

  const demoPasswordHash = hashPassword('Haccp2026!');

  await withTransaction(async (tx) => {
    // 1. Two independent dairy tenants + Platform tenant
    const t1Res = await tx.query<{ id: string }>(
      `INSERT INTO tenants (name, slug, stir_code, legal_address, phone, email, status, timezone, retention_days)
       VALUES (
         '“Sog‘lom Sut Zavodi” MChJ', 'soglom-sut', '304512890',
         'Toshkent viloyati, Zangiota tumani, Sanoat ko‘chasi 14', '+998 71 200-11-22', 'info@soglomsut.uz',
         'ACTIVE', 'Asia/Tashkent', 1825
       ) RETURNING id`
    );
    const t1 = t1Res.rows[0].id;

    const t2Res = await tx.query<{ id: string }>(
      `INSERT INTO tenants (name, slug, stir_code, legal_address, phone, email, status, timezone, retention_days)
       VALUES (
         '“Buxoro Baraka Sut” MChJ', 'buxoro-baraka', '309887412',
         'Buxoro shahri, G‘ijduvon ko‘chasi 48', '+998 65 224-55-00', 'haccp@barakasut.uz',
         'ACTIVE', 'Asia/Tashkent', 1825
       ) RETURNING id`
    );
    const t2 = t2Res.rows[0].id;

    // 2. Sites, Lines, Equipment for Tenant 1
    const s1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO sites (tenant_id, name, address, site_type)
         VALUES ($1, 'Asosiy sutni qayta ishlash sexi', 'Zangiota, Sanoat 14', 'Asosiy zavod')
         RETURNING id`,
        [t1]
      )
    ).rows[0].id;

    const l1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO lines (tenant_id, site_id, name, code)
         VALUES ($1, $2, '1-liniya: Pasterizatsiyalangan sut va qatiq', 'L1-SUT')
         RETURNING id`,
        [t1, s1]
      )
    ).rows[0].id;

    const l2 = (
      await tx.query<{ id: string }>(
        `INSERT INTO lines (tenant_id, site_id, name, code)
         VALUES ($1, $2, '2-liniya: Fermentatsiya (Kefir, Yogurt, Tvorog)', 'L2-FERM')
         RETURNING id`,
        [t1, s1]
      )
    ).rows[0].id;

    const eqPast = (
      await tx.query<{ id: string }>(
        `INSERT INTO equipment (tenant_id, site_id, line_id, name, code, equipment_type)
         VALUES ($1, $2, $3, 'Plastinkali pasterizator APV-5000', 'EQ-PAST-01', 'Pasterizator')
         RETURNING id`,
        [t1, s1, l1]
      )
    ).rows[0].id;

    const eqFerm = (
      await tx.query<{ id: string }>(
        `INSERT INTO equipment (tenant_id, site_id, line_id, name, code, equipment_type)
         VALUES ($1, $2, $3, 'Fermentatsiya tanki FT-2000', 'EQ-FERM-01', 'Fermentatsiya tanki')
         RETURNING id`,
        [t1, s1, l2]
      )
    ).rows[0].id;

    const eqCold = (
      await tx.query<{ id: string }>(
        `INSERT INTO equipment (tenant_id, site_id, line_id, name, code, equipment_type)
         VALUES ($1, $2, $3, 'Tayyor mahsulot sovutkich kamerasi #1', 'EQ-COLD-01', 'Sovutkich kamera')
         RETURNING id`,
        [t1, s1, l1]
      )
    ).rows[0].id;

    // Tenant 2 site & line
    const s2 = (
      await tx.query<{ id: string }>(
        `INSERT INTO sites (tenant_id, name, address, site_type)
         VALUES ($1, 'Buxoro sut sexi', 'Buxoro shahri', 'Asosiy zavod') RETURNING id`,
        [t2]
      )
    ).rows[0].id;

    const l2_t2 = (
      await tx.query<{ id: string }>(
        `INSERT INTO lines (tenant_id, site_id, name, code)
         VALUES ($1, $2, 'Buxoro 1-liniya', 'BX-L1') RETURNING id`,
        [t2, s2]
      )
    ).rows[0].id;

    // 3. Users covering all 8 roles for Tenant 1 + Tenant 2 isolated accounts
    const createUser = async (
      tenantId: string,
      login: string,
      email: string,
      fullName: string,
      role: string,
      lineIds: string[] = [],
      mfaEnabled = false,
      expiresAt: string | null = null
    ) => {
      const isPlat = role === 'SUPER_ADMIN' || role === 'PLATFORM_ADMIN';
      const uRes = await tx.query<{ id: string }>(
        `INSERT INTO users (email, login, full_name, phone, password_hash, mfa_enabled, mfa_code_hint, is_platform_admin)
         VALUES ($1, $2, $3, '+998 90 123-45-67', $4, $5, $6, $7) RETURNING id`,
        [email, login, fullName, demoPasswordHash, mfaEnabled, mfaEnabled ? '202600' : null, isPlat]
      );
      const uid = uRes.rows[0].id;
      await tx.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, role, assigned_line_ids, access_expires_at, status)
         VALUES ($1, $2, $3, $4::uuid[], $5::timestamptz, 'ACTIVE')`,
        [tenantId, uid, role, lineIds, expiresAt]
      );
      return uid;
    };

    const uPlatform = await createUser(t1, 'platform_admin', 'platform@haccp.uz', 'Alisher Karimov (Platforma)', 'SUPER_ADMIN', [], true);
    const uAdmin1 = await createUser(t1, 'admin1', 'admin@soglomsut.uz', 'Dilshod Rahimov (Korxona Admin)', 'COMPANY_ADMIN', [], false);
    const uDir1 = await createUser(t1, 'rahbar1', 'rahbar@soglomsut.uz', 'Rustam Tursunov (Rahbar)', 'DIRECTOR');
    const uHaccp1 = await createUser(t1, 'haccp1', 'haccp@soglomsut.uz', 'Malika Azizova (HACCP menejeri)', 'HACCP_MANAGER');
    const uTech1 = await createUser(t1, 'texnolog1', 'texnolog@soglomsut.uz', 'Sardorbek Olimov (Texnolog)', 'HACCP_MANAGER');
    const uLab1 = await createUser(t1, 'lab1', 'lab@soglomsut.uz', 'Nigora Xolmatova (Laborant)', 'LAB_STAFF');
    const uOp1 = await createUser(t1, 'operator1', 'operator@soglomsut.uz', 'Jasur Qodirov (Operator)', 'OPERATOR', [l1]);
    const uAud1 = await createUser(
      t1,
      'auditor1',
      'auditor@soglomsut.uz',
      'Kamola Yusupova (Auditor)',
      'AUDITOR',
      [],
      false,
      new Date(Date.now() + 30 * 86400_000).toISOString()
    );

    // Tenant 2 users
    const uHaccp2 = await createUser(t2, 'haccp2', 'haccp@barakasut.uz', 'Sherzod Fayziyev (Buxoro HACCP)', 'HACCP_MANAGER');
    await createUser(t2, 'operator2', 'operator@barakasut.uz', 'Bobur Saidov (Buxoro Operator)', 'OPERATOR', [l2_t2]);

    // 4. Products for Tenant 1 (all 5 dairy products from TZ 3.2)
    const insertProduct = async (
      tenantId: string,
      code: string,
      name: string,
      category: string,
      shelfLifeDays: number,
      intendedUse: string
    ) => {
      const r = await tx.query<{ id: string }>(
        `INSERT INTO products (tenant_id, code, name, category, shelf_life_days, storage_temp_min, storage_temp_max, intended_use)
         VALUES ($1, $2, $3, $4, $5, 2, 6, $6) RETURNING id`,
        [tenantId, code, name, category, shelfLifeDays, intendedUse]
      );
      return r.rows[0].id;
    };

    const pMilk = await insertProduct(t1, 'PRD-SUT-01', 'Pasterizatsiyalangan ichimlik suti 3.2%', 'MILK', 7, 'Keng aholi uchun tayyor ichimlik mahsuloti');
    const pQatiq = await insertProduct(t1, 'PRD-QAT-01', 'Tabiiy qatiq 3.2%', 'QATIQ', 10, 'Termik ishlovsiz iste’mol qilinadigan nordon sut mahsuloti');
    const pKefir = await insertProduct(t1, 'PRD-KEF-01', 'Kefir 2.5%', 'KEFIR', 12, 'Kundalik iste’mol uchun fermentatsiyalangan ichimlik');
    const pYogurt = await insertProduct(t1, 'PRD-YOG-01', 'Mevali yogurt 2.5%', 'YOGURT', 14, 'Bolalar va kattalar uchun tayyor desert mahsulot');
    const pTvorog = await insertProduct(t1, 'PRD-TVO-01', 'Tvorog 5%', 'TVOROG', 7, 'Bevosita yoki pazandalikda iste’mol qilinadi');

    // Tenant 2 product
    const pMilk2 = await insertProduct(t2, 'BX-SUT-01', 'Buxoro pasterizatsiyalangan suti 2.5%', 'MILK', 5, 'Umumiy iste’mol');

    // 5. Process Flow Diagram Version 1 (APPROVED) for Milk + 8 stages from TZ 3.1
    const dairyStages = [
      { code: 'ST-01', name: 'Xom sutni qabul qilish', in: 'Xom sigir suti', out: 'Tekshirilgan xom sut', ccp: false },
      { code: 'ST-02', name: 'Filtrlash va dastlabki ishlov', in: 'Xom sut', out: 'Tozalangan va sovitilgan sut', ccp: false },
      { code: 'ST-03', name: 'Pasterizatsiya', in: 'Tozalangan sut', out: 'Pasterizatsiyalangan sut', ccp: true },
      { code: 'ST-04', name: 'Sovitish', in: 'Issiq sut', out: 'Sovitilgan sut (4 °C)', ccp: false },
      { code: 'ST-05', name: 'Achitish / fermentatsiya', in: 'Sut + starter madaniyat', out: 'Fermentatsiyalangan massa', ccp: true },
      { code: 'ST-06', name: 'Qadoqlash', in: 'Tayyor mahsulot + qadoq', out: 'Qadoqlangan mahsulot', ccp: false },
      { code: 'ST-07', name: 'Tayyor mahsulotni saqlash', in: 'Qadoqlangan mahsulot', out: 'Sovutkich ombori zaxirasi', ccp: true },
      { code: 'ST-08', name: 'Jo‘natish', in: 'Tayyor partiya', out: 'Mijozga yetkazish', ccp: false },
    ];

    const flow1Res = await tx.query<{ id: string }>(
      `INSERT INTO process_flow_versions (
         tenant_id, product_id, version_no, status, diagram_json,
         verified_onsite_at, verified_by, approved_by, approved_at, created_by
       ) VALUES ($1, $2, 1, 'APPROVED', $3::jsonb, NOW() - INTERVAL '10 days', $4, $5, NOW() - INTERVAL '9 days', $4)
       RETURNING id`,
      [t1, pMilk, JSON.stringify(dairyStages), uHaccp1, uDir1]
    );
    const flow1 = flow1Res.rows[0].id;

    const stageIds: Record<string, string> = {};
    for (let i = 0; i < dairyStages.length; i++) {
      const st = dairyStages[i];
      const sr = await tx.query<{ id: string }>(
        `INSERT INTO process_stages (tenant_id, flow_version_id, stage_order, stage_code, name, inputs, outputs, is_ccp_candidate)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [t1, flow1, i + 1, st.code, st.name, st.in, st.out, st.ccp]
      );
      stageIds[st.code] = sr.rows[0].id;
    }

    // 6. HACCP Team Members
    await tx.query(
      `INSERT INTO haccp_team_members (tenant_id, user_id, full_name, position, haccp_role, qualification, responsibilities)
       VALUES
         ($1, $2, 'Malika Azizova', 'Sifat bo‘limi boshlig‘i', 'HACCP jamoa rahbari', 'ISO 22000 / Codex HACCP sertifikati', 'Xavf tahlili, CCP nazorati, ichki audit'),
         ($1, $3, 'Sardorbek Olimov', 'Bosh texnolog', 'Texnologik ekspert', 'Oziq-ovqat texnologiyasi muhandisi', 'Pasterizatsiya va fermentatsiya sxemalarini asoslash'),
         ($1, $4, 'Nigora Xolmatova', 'Laboratoriya mudiri', 'Mikrobiologiya va kimyo mutaxassisi', 'Sut laboratoriyasi mutaxassisi', 'Antibiotik, pH, mikrobiologik verifikatsiya')`,
      [t1, uHaccp1, uTech1, uLab1]
    );

    // 7. Approved HACCP Plan Version 1 (Tenant 1) + Hazard Analysis + Control Points (CCP/OPRP)
    const plan1Id = (
      await tx.query<{ id: string }>(
        `INSERT INTO haccp_plan_versions (
           tenant_id, product_id, flow_version_id, version_no, title, status,
           notes, created_by, approved_by, approved_at
         ) VALUES (
           $1, $2, $3, 1, 'Ichimlik suti va sut mahsulotlari HACCP rejasi v1.0', 'APPROVED',
           'Korxonaning APV-5000 pasterizatori va sovutkich kamerasi validatsiyasi asosida tasdiqlangan',
           $4, $5, NOW() - INTERVAL '8 days'
         ) RETURNING id`,
        [t1, pMilk, flow1, uHaccp1, uDir1]
      )
    ).rows[0].id;

    const haPast = (
      await tx.query<{ id: string }>(
        `INSERT INTO hazard_analyses (
           tenant_id, plan_version_id, stage_id, stage_name, hazard_type, hazard_description,
           cause, likelihood, severity, risk_score, existing_controls, additional_controls,
           classification, decision_q1, decision_q2, decision_q3, decision_q4,
           justification, responsible_name, created_by
         ) VALUES (
           $1, $2, $3, 'Pasterizatsiya', 'BIOLOGICAL',
           'Salmonella spp., Listeria monocytogenes va E.coli patogenlarining tirik qolishi',
           'Haroratning yetarli emasligi yoki ushlab turish vaqtining qisqarishi',
           3, 5, 15, 'Avtomatik termostat, oqim qaytarish klapani, IoT harorat sensori',
           'Har smenada ikkilamchi termometr bilan solishtirish',
           'CCP', 'Ha', 'Ha', 'Ha', 'Yo‘q',
           'Pasterizatsiya patogen mikroorganizmlarni yo‘q qilish uchun mo‘ljallangan oxirgi termik bosqich (Codex Q2=Ha).',
           'Malika Azizova', $4
         ) RETURNING id`,
        [t1, plan1Id, stageIds['ST-03'], uHaccp1]
      )
    ).rows[0].id;

    const haFerm = (
      await tx.query<{ id: string }>(
        `INSERT INTO hazard_analyses (
           tenant_id, plan_version_id, stage_id, stage_name, hazard_type, hazard_description,
           cause, likelihood, severity, risk_score, existing_controls, additional_controls,
           classification, decision_q1, decision_q2, decision_q3, decision_q4,
           justification, responsible_name, created_by
         ) VALUES (
           $1, $2, $3, 'Achitish / fermentatsiya', 'BIOLOGICAL',
           'Staphylococcus aureus enterotoksini rivojlanishi',
           'Sekin kislotalanish (pH tushmasligi) yoki fermentatsiya harorati buzilishi',
           2, 4, 8, 'Starter madaniyat nazorati va pH o‘lchash',
           'IoT pH zondini har hafta bufer eritmasida kalibrlash',
           'OPRP', 'Ha', 'Yo‘q', 'Ha', 'Ha',
           'Qatiq va yogurtda pH 4.6 dan pastga tushishi kerak; OPRP sifatida qat’iy monitoring olib boriladi.',
           'Sardorbek Olimov', $4
         ) RETURNING id`,
        [t1, plan1Id, stageIds['ST-05'], uHaccp1]
      )
    ).rows[0].id;

    const haCold = (
      await tx.query<{ id: string }>(
        `INSERT INTO hazard_analyses (
           tenant_id, plan_version_id, stage_id, stage_name, hazard_type, hazard_description,
           cause, likelihood, severity, risk_score, existing_controls, additional_controls,
           classification, decision_q1, decision_q2, decision_q3, decision_q4,
           justification, responsible_name, created_by
         ) VALUES (
           $1, $2, $3, 'Tayyor mahsulotni saqlash', 'BIOLOGICAL',
           'Saqlash davrida psixrotrof mikroflora ko‘payishi',
           'Sovutkich kamerasi haroratining +6 °C dan oshib ketishi',
           3, 4, 12, 'Uzluksiz IoT harorat monitoringi va eshik zichlagichlari nazorati',
           'Kamera eshigini ochiq qoldirmaslik SOP-04',
           'CCP', 'Ha', 'Yo‘q', 'Ha', 'Yo‘q',
           'Keyingi termik bosqich yo‘q, sovuq zanjir uzilishi mahsulot xavfsizligiga bevosita ta’sir qiladi (Q4=Yo‘q).',
           'Malika Azizova', $4
         ) RETURNING id`,
        [t1, plan1Id, stageIds['ST-07'], uHaccp1]
      )
    ).rows[0].id;

    // Control Points (CCP-1, OPRP-1, CCP-2)
    const cp1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO control_points (
           tenant_id, plan_version_id, hazard_analysis_id, stage_id, cp_code, cp_type,
           name, metric, unit, critical_min, critical_max, warning_min, warning_max,
           monitoring_method, monitoring_frequency_min, responsible_role,
           preplanned_corrective_action, validation_evidence
         ) VALUES (
           $1, $2, $3, $4, 'CCP-1', 'CCP',
           'Pasterizatsiya harorati', 'TEMPERATURE', '°C', 72.0, 78.0, 73.0, 77.0,
           'IoT PT100 sensori (uzluksiz) + operator har soatda nazorat jurnali', 60, 'OPERATOR',
           'Oqimni qaytarish klapanini yoqish, partiyani HOLD ga olish, sababni bartaraf etib qayta pasterizatsiya baholash',
           'APV-5000 validatsiya bayonnomasi №2026-01 (72 °C / 15 s)'
         ) RETURNING id`,
        [t1, plan1Id, haPast, stageIds['ST-03']]
      )
    ).rows[0].id;

    const cp2 = (
      await tx.query<{ id: string }>(
        `INSERT INTO control_points (
           tenant_id, plan_version_id, hazard_analysis_id, stage_id, cp_code, cp_type,
           name, metric, unit, critical_min, critical_max, warning_min, warning_max,
           monitoring_method, monitoring_frequency_min, responsible_role,
           preplanned_corrective_action, validation_evidence
         ) VALUES (
           $1, $2, $3, $4, 'OPRP-1', 'OPRP',
           'Fermentatsiya yakuniy pH darajasi', 'PH', 'pH', 4.10, 4.65, 4.20, 4.55,
           'IoT pH zondi va laboratoriya pH-metri bilan tasdiqlash', 120, 'OPERATOR',
           'Fermentatsiya vaqtini uzaytirish, starter faolligini tekshirish, partiyani ushlab turish',
           'Qatiq va yogurt texnologik reglament №04'
         ) RETURNING id`,
        [t1, plan1Id, haFerm, stageIds['ST-05']]
      )
    ).rows[0].id;

    const cp3 = (
      await tx.query<{ id: string }>(
        `INSERT INTO control_points (
           tenant_id, plan_version_id, hazard_analysis_id, stage_id, cp_code, cp_type,
           name, metric, unit, critical_min, critical_max, warning_min, warning_max,
           monitoring_method, monitoring_frequency_min, responsible_role,
           preplanned_corrective_action, validation_evidence
         ) VALUES (
           $1, $2, $3, $4, 'CCP-2', 'CCP',
           'Sovutkich kamerasi harorati', 'TEMPERATURE', '°C', 1.0, 6.0, 2.0, 5.2,
           'Uzluksiz IoT sensor + smena boshida qo‘lda tekshiruv', 120, 'OPERATOR',
           'Zaxira sovutish agregatini yoqish, partiyalarni boshqa kameraga ko‘chirish va haroratni baholash',
           'Sovuq zanjir validatsiyasi 2026'
         ) RETURNING id`,
        [t1, plan1Id, haCold, stageIds['ST-07']]
      )
    ).rows[0].id;

    // Tenant 2 minimal plan so AT-01 / isolation tests have independent data
    const plan2Id = (
      await tx.query<{ id: string }>(
        `INSERT INTO haccp_plan_versions (tenant_id, product_id, version_no, title, status, created_by, approved_by, approved_at)
         VALUES ($1, $2, 1, 'Buxoro sut HACCP rejasi v1', 'APPROVED', $3, $3, NOW()) RETURNING id`,
        [t2, pMilk2, uHaccp2]
      )
    ).rows[0].id;

    await tx.query(
      `INSERT INTO control_points (
         tenant_id, plan_version_id, cp_code, cp_type, name, metric, unit,
         critical_min, critical_max, monitoring_method, monitoring_frequency_min, preplanned_corrective_action
       ) VALUES ($1, $2, 'BX-CCP-1', 'CCP', 'Buxoro pasterizator harorati', 'TEMPERATURE', '°C', 74.0, 80.0, 'Sensor + jurnal', 60, 'Oqimni qaytarish')`,
      [t2, plan2Id]
    );

    // 8. Batches (Raw Milk -> Production -> Shipment) for Tenant 1
    const raw1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO raw_milk_batches (
           tenant_id, site_id, batch_code, supplier_name, received_at, quantity_liters,
           temp_c, organoleptic_ok, antibiotic_test_ok, acidity_t, density, fat_pct, status, recorded_by
         ) VALUES (
           $1, $2, 'RM-2026-1210-A', '“Zangiota Agro Sut” fermer xo‘jaligi', NOW() - INTERVAL '6 hours', 4200,
           4.2, TRUE, TRUE, 17.5, 1.029, 3.8, 'ACCEPTED', $3
         ) RETURNING id`,
        [t1, s1, uLab1]
      )
    ).rows[0].id;

    const batch1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO production_batches (
           tenant_id, site_id, line_id, product_id, raw_milk_batch_id, batch_code,
           planned_qty, actual_qty, unit, started_at, expiry_at, status, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, 'PB-SUT-261210-01',
           2000, 1980, 'litr', NOW() - INTERVAL '5 hours', NOW() + INTERVAL '7 days', 'RELEASED', $6
         ) RETURNING id`,
        [t1, s1, l1, pMilk, raw1, uTech1]
      )
    ).rows[0].id;

    const batch2 = (
      await tx.query<{ id: string }>(
        `INSERT INTO production_batches (
           tenant_id, site_id, line_id, product_id, raw_milk_batch_id, batch_code,
           planned_qty, actual_qty, unit, started_at, expiry_at, status, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, 'PB-QAT-261210-02',
           1200, 1185, 'kg', NOW() - INTERVAL '4 hours', NOW() + INTERVAL '10 days', 'IN_PROGRESS', $6
         ) RETURNING id`,
        [t1, s1, l2, pQatiq, raw1, uTech1]
      )
    ).rows[0].id;

    await tx.query(
      `INSERT INTO shipment_batches (
         tenant_id, production_batch_id, shipment_code, customer_name, vehicle_no, dispatch_temp_c, quantity, unit, dispatched_at, recorded_by
       ) VALUES (
         $1, $2, 'SHP-261210-01', '“Korzinka” savdo tarmog‘i (Toshkent)', '01 A 774 BA', 4.1, 1500, 'litr', NOW() - INTERVAL '1 hour', $3
       )`,
      [t1, batch1, uOp1]
    );

    // 9. IoT Devices for Tenant 1 (clearly labeled DEMO_SIMULATOR / REAL)
    const devTokenPlain = 'demo-device-secret-2026';
    const devTokenHash = sha256Hex(devTokenPlain);

    const devPast = (
      await tx.query<{ id: string }>(
        `INSERT INTO iot_devices (
           tenant_id, site_id, line_id, equipment_id, control_point_id,
           device_code, name, device_type, model, serial_number, metric, unit,
           location_name, integration_mode, device_token_hash, heartbeat_timeout_sec,
           installed_at, last_calibrated_at, next_calibration_due_at, last_seen_at, last_value, comm_status
         ) VALUES (
           $1, $2, $3, $4, $5,
           'IOT-PAST-01', 'Pasterizator chiqish harorati sensori', 'Harorat (PT100)', 'PT100 + Industrial Gateway GW-200', 'SN-PT100-8841',
           'TEMPERATURE', '°C', '1-liniya / APV-5000 chiqishi', 'DEMO_SIMULATOR', $6, 180,
           NOW() - INTERVAL '90 days', NOW() - INTERVAL '30 days', NOW() + INTERVAL '150 days',
           NOW() - INTERVAL '20 seconds', 74.6, 'ONLINE'
         ) RETURNING id`,
        [t1, s1, l1, eqPast, cp1, devTokenHash]
      )
    ).rows[0].id;

    const devFerm = (
      await tx.query<{ id: string }>(
        `INSERT INTO iot_devices (
           tenant_id, site_id, line_id, equipment_id, control_point_id,
           device_code, name, device_type, model, serial_number, metric, unit,
           location_name, integration_mode, device_token_hash, heartbeat_timeout_sec,
           installed_at, last_calibrated_at, next_calibration_due_at, last_seen_at, last_value, comm_status
         ) VALUES (
           $1, $2, $3, $4, $5,
           'IOT-FERM-PH1', 'Fermentatsiya tanki pH zondi', 'pH sensori', 'Hamilton InPro-3250i', 'SN-PH-4410',
           'PH', 'pH', '2-liniya / FT-2000 tanki', 'DEMO_SIMULATOR', $6, 180,
           NOW() - INTERVAL '60 days', NOW() - INTERVAL '190 days', NOW() - INTERVAL '10 days',
           NOW() - INTERVAL '45 seconds', 4.42, 'ONLINE'
         ) RETURNING id`,
        [t1, s1, l2, eqFerm, cp2, devTokenHash]
      )
    ).rows[0].id;

    const devCold = (
      await tx.query<{ id: string }>(
        `INSERT INTO iot_devices (
           tenant_id, site_id, line_id, equipment_id, control_point_id,
           device_code, name, device_type, model, serial_number, metric, unit,
           location_name, integration_mode, device_token_hash, heartbeat_timeout_sec,
           installed_at, last_calibrated_at, next_calibration_due_at, last_seen_at, last_value, comm_status
         ) VALUES (
           $1, $2, $3, $4, $5,
           'IOT-COLD-01', 'Sovutkich kamera #1 harorati', 'Harorat (DS18B20/Modbus)', 'Modbus-TH04', 'SN-COLD-9921',
           'TEMPERATURE', '°C', 'Tayyor mahsulot kamerasi #1', 'DEMO_SIMULATOR', $6, 180,
           NOW() - INTERVAL '120 days', NOW() - INTERVAL '20 days', NOW() + INTERVAL '160 days',
           NOW() - INTERVAL '15 minutes', 4.8, 'OFFLINE'
         ) RETURNING id`,
        [t1, s1, l1, eqCold, cp3, devTokenHash]
      )
    ).rows[0].id;

    // Tenant 2 IoT device (to verify isolation)
    await tx.query(
      `INSERT INTO iot_devices (
         tenant_id, site_id, line_id, device_code, name, device_type, model, serial_number,
         metric, unit, location_name, integration_mode, device_token_hash, last_seen_at, last_value, comm_status
       ) VALUES (
         $1, $2, $3, 'BX-IOT-01', 'Buxoro pasterizator sensori', 'Harorat', 'PT100', 'SN-BX-001',
         'TEMPERATURE', '°C', 'Buxoro 1-liniya', 'DEMO_SIMULATOR', $4, NOW() - INTERVAL '30 seconds', 75.8, 'ONLINE'
       )`,
      [t2, s2, l2_t2, devTokenHash]
    );

    // 10. Seed 60 time-series IoT readings for devPast (last 6 hours, every 6 min) + 1 critical spike
    for (let i = 60; i >= 1; i--) {
      const ts = new Date(Date.now() - i * 6 * 60_000).toISOString();
      const isSpike = i === 18;
      const val = isSpike ? 69.8 : Number((74.5 + Math.sin(i / 4) * 0.8).toFixed(2));
      const status = isSpike ? 'CRITICAL' : 'NORMAL';
      const rIns = await tx.query<{ id: string }>(
        `INSERT INTO iot_readings (
           tenant_id, device_id, control_point_id, plan_version_id, production_batch_id,
           message_id, metric, value, unit, status, measured_at, received_at, is_buffered_late
         ) VALUES ($1, $2, $3, $4, $5, $6, 'TEMPERATURE', $7, '°C', $8, $9, $9, FALSE)
         RETURNING id::text`,
        [t1, devPast, cp1, plan1Id, batch1, `seed-past-${i}`, val, status, ts]
      );
      if (isSpike) {
        const devId = (
          await tx.query<{ id: string }>(
            `INSERT INTO deviations (
               tenant_id, control_point_id, iot_reading_id, device_id, production_batch_id,
               severity, source_type, title, description, metric, observed_value, limit_text,
               status, product_disposition, assigned_to, detected_at
             ) VALUES (
               $1, $2, $3::bigint, $4, $5,
               'CRITICAL', 'IOT', 'IoT IOT-PAST-01 (CCP-1): Kritik og‘ish',
               'Pasterizatsiya harorati 69.8 °C ga tushdi (kritik limit 72.0 .. 78.0 °C).',
               'TEMPERATURE', 69.8, '72 .. 78 °C', 'OPEN', 'HOLD', $6, $7
             ) RETURNING id`,
            [t1, cp1, rIns.rows[0].id, devPast, batch1, uHaccp1, ts]
          )
        ).rows[0].id;
        await tx.query(
          `INSERT INTO notifications (tenant_id, target_role, severity, title, body, entity_type, entity_id)
           VALUES ($1, 'HACCP_MANAGER', 'CRITICAL', 'CCP-1 Kritik og‘ish: 69.8 °C', 'PB-SUT-261210-01 partiyasida pasterizatsiya harorati tushishi qayd etildi.', 'DEVIATION', $2)`,
          [t1, devId]
        );
      }
    }

    // Seed readings for devFerm & devCold
    for (let i = 24; i >= 1; i--) {
      const ts = new Date(Date.now() - i * 15 * 60_000).toISOString();
      await tx.query(
        `INSERT INTO iot_readings (
           tenant_id, device_id, control_point_id, plan_version_id, production_batch_id,
           message_id, metric, value, unit, status, measured_at, received_at
         ) VALUES ($1, $2, $3, $4, $5, $6, 'PH', $7, 'pH', 'NORMAL', $8, $8)`,
        [t1, devFerm, cp2, plan1Id, batch2, `seed-ferm-${i}`, Number((4.45 - (24 - i) * 0.005).toFixed(2)), ts]
      );
      await tx.query(
        `INSERT INTO iot_readings (
           tenant_id, device_id, control_point_id, plan_version_id,
           message_id, metric, value, unit, status, measured_at, received_at
         ) VALUES ($1, $2, $3, $4, $5, 'TEMPERATURE', $6, '°C', 'NORMAL', $7, $7)`,
        [t1, devCold, cp3, plan1Id, `seed-cold-${i}`, Number((4.3 + (i % 4) * 0.2).toFixed(2)), ts]
      );
    }

    // 11. Manual monitoring records across journals
    await tx.query(
      `INSERT INTO monitoring_records (
         tenant_id, site_id, line_id, product_id, production_batch_id, control_point_id, plan_version_id,
         source_type, journal_type, metric, value, unit, result_status, measured_at, recorded_by, note
       ) VALUES
         ($1, $2, $3, $4, $5, $6, $7, 'MANUAL', 'PASTEURIZATION', 'TEMPERATURE', 74.8, '°C', 'NORMAL', NOW() - INTERVAL '3 hours', $8, 'Nazorat termometri bilan tasdiqlandi'),
         ($1, $2, $9, $10, $11, $12, $7, 'MANUAL', 'FERMENTATION', 'PH', 4.38, 'pH', 'NORMAL', NOW() - INTERVAL '2 hours', $8, 'Qatiq ivish darajasi me’yorida'),
         ($1, $2, $3, $4, $5, $13, $7, 'MANUAL', 'STORAGE', 'TEMPERATURE', 4.1, '°C', 'NORMAL', NOW() - INTERVAL '1 hour', $8, 'Sovutkich kamera #1 eshigi zich yopilgan')`,
      [t1, s1, l1, pMilk, batch1, cp1, plan1Id, uOp1, l2, pQatiq, batch2, cp2, cp3]
    );

    // 12. Documents, Lab Tests, Verifications
    const doc1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO documents (tenant_id, doc_code, title, category, current_version_no, status, created_by)
         VALUES ($1, 'SOP-01', 'Pasterizatsiya va oqim qaytarish klapanini tekshirish yo‘riqnomasi', 'SOP', 1, 'APPROVED', $2)
         RETURNING id`,
        [t1, uHaccp1]
      )
    ).rows[0].id;

    await tx.query(
      `INSERT INTO document_versions (
         tenant_id, document_id, version_no, file_name, mime_type, file_size, storage_path, sha256, change_note, uploaded_by, approved_by, approved_at
       ) VALUES ($1, $2, 1, 'SOP-01-pasterizatsiya.txt', 'text/plain', 512, 'seed/SOP-01-pasterizatsiya.txt', $3, 'Dastlabki tasdiqlangan versiya', $4, $5, NOW())`,
      [t1, doc1, sha256Hex('SOP-01-seed'), uHaccp1, uDir1]
    );

    await tx.query(
      `INSERT INTO lab_tests (
         tenant_id, raw_milk_batch_id, production_batch_id, sample_code, test_type, result_value, unit, passed, protocol_doc_id, tested_by, approved_by
       ) VALUES
         ($1, $2, NULL, 'LAB-RM-001', 'Beta-laktam antibiotik qoldig‘i (Delvotest)', 'Manfiy (0)', 'ppb', TRUE, $3, $4, $5),
         ($1, NULL, $6, 'LAB-FIN-002', 'Ishqoriy fosfataza testi (pasterizatsiya verifikatsiyasi)', 'Manfiy', 'mU/L', TRUE, $3, $4, $5)`,
      [t1, raw1, doc1, uLab1, uHaccp1, batch1]
    );

    await tx.query(
      `INSERT INTO verifications (
         tenant_id, plan_version_id, audit_type, title, scheduled_date, completed_date, findings, evidence_note, status, auditor_name, created_by
       ) VALUES
         ($1, $2, 'CALIBRATION_CHECK', 'pH zond IOT-FERM-PH1 kalibrlash muddati tekshiruvi', CURRENT_DATE, NULL, 'Kalibrlash muddati 10 kun oldin tugagan — qayta kalibrlash zarur', 'Zond bufer eritmasi bilan tekshirilsin', 'IN_PROGRESS', 'Malika Azizova', $3),
         ($1, $2, 'INTERNAL_AUDIT', '1-liniya oylik HACCP ichki auditi', CURRENT_DATE - INTERVAL '5 days', CURRENT_DATE - INTERVAL '4 days', 'Jurnallar to‘liq yuritilgan, 1 ta kamera sensori aloqasi tekshirildi', 'Protokol #IA-2026-12', 'COMPLETED', 'Malika Azizova', $3)`,
      [t1, plan1Id, uHaccp1]
    );

    // 13. Initial Guide Progress & Audit Log
    await tx.query(
      `INSERT INTO haccp_guide_progress (tenant_id, step_key, completed, notes, updated_by)
       VALUES
         ($1, 'pre_1_team', TRUE, '3 nafar mutaxassis kiritildi', $2),
         ($1, 'pre_2_product', TRUE, '5 ta sut mahsuloti ro‘yxatga olindi', $2),
         ($1, 'pre_4_flow', TRUE, 'Oqim diagrammasi tasdiqlandi', $2)`,
      [t1, uHaccp1]
    );

    await tx.query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, actor_name, actor_role, action, entity_type, entity_id, new_value, reason)
       VALUES ($1, $2, 'Malika Azizova', 'HACCP_MANAGER', 'SEED_INITIALIZED', 'tenant', $3, '{"plan":"v1.0","products":5,"devices":3}'::jsonb, 'Demo korxona ma’lumotlari yaratildi')`,
      [t1, uHaccp1, t1]
    );

    // Keep reference to unused variables clean
    void uPlatform;
    void uAdmin1;
    void uAud1;
    void pKefir;
    void pYogurt;
    void pTvorog;
  });

  console.log('Demo ma’lumotlar muvaffaqiyatli yaratildi (2 ta korxona, 8 rol, 5 mahsulot, 3 IoT sensor).');
}

if (require.main === module) {
  seedIfEmpty()
    .then(() => closeDb())
    .catch(async (err) => {
      console.error('Seed xatosi:', err);
      await closeDb();
      process.exit(1);
    });
}
