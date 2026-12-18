import crypto from 'node:crypto';
import { dbQuery, withTransaction, closeDb } from './client';
import { hashPassword } from '@/modules/auth/password';
import { runMigrations } from './migrate';

export interface SeededRbacAccount {
  email: string;
  login: string;
  role: string;
  tenantName: string;
  tempPassword: string;
}

function generateTempPassword(): string {
  const token = crypto.randomBytes(6).toString('base64url').replace(/[^A-Za-z0-9]/g, 'X').slice(0, 8);
  return `Sut#${token}9a`;
}

export async function seedDevRbacAccounts(): Promise<SeededRbacAccount[]> {
  if (process.env.NODE_ENV === 'production') {
    console.log('Production muhitida development RBAC test akkauntlari yaratilmaydi.');
    return [];
  }

  await runMigrations();

  const generated: SeededRbacAccount[] = [];

  await withTransaction(async (tx) => {
    // Ensure 2 enterprises exist without modifying existing records
    let t1Res = await tx.query<{ id: string; name: string }>(
      `SELECT id, name FROM tenants WHERE slug = 'soglom-sut' LIMIT 1`
    );
    if (!t1Res.rows[0]) {
      t1Res = await tx.query<{ id: string; name: string }>(
        `INSERT INTO tenants (name, slug, stir_code, legal_address, phone, email, status, timezone, retention_days)
         VALUES (
           '“Sog‘lom Sut Zavodi” MChJ', 'soglom-sut', '304512890',
           'Toshkent viloyati, Zangiota tumani, Sanoat ko‘chasi 14', '+998 71 200-11-22', 'info@soglomsut.uz',
           'ACTIVE', 'Asia/Tashkent', 1825
         ) RETURNING id, name`
      );
    }
    const t1 = t1Res.rows[0];

    let t2Res = await tx.query<{ id: string; name: string }>(
      `SELECT id, name FROM tenants WHERE slug = 'buxoro-baraka' LIMIT 1`
    );
    if (!t2Res.rows[0]) {
      t2Res = await tx.query<{ id: string; name: string }>(
        `INSERT INTO tenants (name, slug, stir_code, legal_address, phone, email, status, timezone, retention_days)
         VALUES (
           '“Buxoro Baraka Sut” MChJ', 'buxoro-baraka', '309887412',
           'Buxoro shahri, G‘ijduvon ko‘chasi 48', '+998 65 224-55-00', 'haccp@barakasut.uz',
           'ACTIVE', 'Asia/Tashkent', 1825
         ) RETURNING id, name`
      );
    }

    const lineRes = await tx.query<{ id: string }>(
      `SELECT id FROM lines WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [t1.id]
    );
    const primaryLineId = lineRes.rows[0]?.id ? [lineRes.rows[0].id] : [];

    // Ensure enterprise subscriptions exist for both tenants
    const starterPlan = await tx.query<{ id: string }>(
      `SELECT id FROM subscription_plans WHERE code = 'STANDARD' LIMIT 1`
    );
    if (starterPlan.rows[0]) {
      for (const tid of [t1.id, t2Res.rows[0].id]) {
        const subCheck = await tx.query<{ id: string }>(
          `SELECT id FROM tenant_subscriptions WHERE tenant_id = $1 LIMIT 1`,
          [tid]
        );
        if (!subCheck.rows[0]) {
          await tx.query(
            `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, ends_at)
             VALUES ($1, $2, 'ACTIVE', NOW() + INTERVAL '365 days')`,
            [tid, starterPlan.rows[0].id]
          );
        }
      }
    }

    const specs: Array<{
      email: string;
      login: string;
      fullName: string;
      role: 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'DIRECTOR' | 'HACCP_MANAGER' | 'LAB_STAFF' | 'OPERATOR' | 'AUDITOR';
      lineIds: string[];
      stage: string;
      auditWindow: boolean;
    }> = [
      {
        email: 'superadmin@test.local',
        login: 'superadmin_dev',
        fullName: 'Alisher Karimov (SuperAdmin)',
        role: 'SUPER_ADMIN',
        lineIds: [],
        stage: '',
        auditWindow: false,
      },
      {
        email: 'admin@test.local',
        login: 'admin_dev',
        fullName: 'Dilshod Rahimov (Korxona Admin)',
        role: 'COMPANY_ADMIN',
        lineIds: [],
        stage: '',
        auditWindow: false,
      },
      {
        email: 'director@test.local',
        login: 'director_dev',
        fullName: 'Rustam Tursunov (Korxona Rahbari)',
        role: 'DIRECTOR',
        lineIds: [],
        stage: '',
        auditWindow: false,
      },
      {
        email: 'haccp@test.local',
        login: 'haccp_dev',
        fullName: 'Malika Azizova (HACCP Menejeri)',
        role: 'HACCP_MANAGER',
        lineIds: [],
        stage: '',
        auditWindow: false,
      },
      {
        email: 'laboratory@test.local',
        login: 'laboratory_dev',
        fullName: 'Jasur Soliqov (Laboratoriya)',
        role: 'LAB_STAFF',
        lineIds: [],
        stage: 'Laboratoriya',
        auditWindow: false,
      },
      {
        email: 'operator@test.local',
        login: 'operator_dev',
        fullName: 'Farrux Alimov (Operator L1)',
        role: 'OPERATOR',
        lineIds: primaryLineId,
        stage: 'Pasterizatsiya',
        auditWindow: false,
      },
      {
        email: 'auditor@test.local',
        login: 'auditor_dev',
        fullName: 'Kamola Islomova (Auditor)',
        role: 'AUDITOR',
        lineIds: [],
        stage: '',
        auditWindow: true,
      },
    ];

    let operatorUserId: string | null = null;
    let labUserId: string | null = null;

    for (const s of specs) {
      const tempPassword = generateTempPassword();
      const pwHash = hashPassword(tempPassword);

      const existingUser = await tx.query<{ id: string }>(
        `SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(login) = LOWER($2) LIMIT 1`,
        [s.email, s.login]
      );

      let userId = existingUser.rows[0]?.id;
      const isPlat = s.role === 'SUPER_ADMIN';
      if (!userId) {
        const ins = await tx.query<{ id: string }>(
          `INSERT INTO users (email, login, full_name, password_hash, is_active, mfa_enabled, must_change_password, is_platform_admin)
           VALUES ($1, $2, $3, $4, TRUE, FALSE, FALSE, $5) RETURNING id`,
          [s.email, s.login, s.fullName, pwHash, isPlat]
        );
        userId = ins.rows[0].id;
      } else {
        await tx.query(
          `UPDATE users SET password_hash = $1, is_active = TRUE, must_change_password = FALSE, is_platform_admin = (is_platform_admin OR $3) WHERE id = $2`,
          [pwHash, userId, isPlat]
        );
      }

      if (s.role === 'OPERATOR') operatorUserId = userId;
      if (s.role === 'LAB_STAFF') labUserId = userId;

      const memRes = await tx.query<{ id: string }>(
        `SELECT id FROM tenant_memberships WHERE tenant_id = $1 AND user_id = $2 LIMIT 1`,
        [t1.id, userId]
      );

      const auditStartSql = s.auditWindow ? `NOW() - INTERVAL '1 day'` : 'NULL';
      const auditEndSql = s.auditWindow ? `NOW() + INTERVAL '30 days'` : 'NULL';
      const auditScope = s.auditWindow ? 'To‘liq HACCP va IoT audit dalillari' : '';

      if (!memRes.rows[0]) {
        await tx.query(
          `INSERT INTO tenant_memberships (
             tenant_id, user_id, role, assigned_line_ids, assigned_stage, status,
             audit_starts_at, access_expires_at, audit_scope
           ) VALUES ($1, $2, $3, $4::uuid[], $5, 'ACTIVE', ${auditStartSql}, ${auditEndSql}, $6)`,
          [t1.id, userId, s.role, s.lineIds, s.stage, auditScope]
        );
      } else {
        await tx.query(
          `UPDATE tenant_memberships
           SET role = $1, assigned_line_ids = $2::uuid[], assigned_stage = $3, status = 'ACTIVE',
               audit_starts_at = ${auditStartSql}, access_expires_at = ${auditEndSql}, audit_scope = $4
           WHERE id = $5`,
          [s.role, s.lineIds, s.stage, auditScope, memRes.rows[0].id]
        );
      }

      generated.push({
        email: s.email,
        login: s.login,
        role: s.role,
        tenantName: t1.name,
        tempPassword,
      });
    }

    // Seed starter operator & lab tasks if none exist yet
    const taskCount = await tx.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM operator_tasks WHERE tenant_id = $1`, [t1.id]);
    if (taskCount.rows[0].c === 0 && operatorUserId) {
      await tx.query(
        `INSERT INTO operator_tasks (tenant_id, line_id, stage_name, title, task_type, assigned_user_id, due_at)
         VALUES ($1, $2, 'Pasterizatsiya', 'Pasterizator haroratini soatlik tekshirish (CCP-1)', 'MONITORING', $3, NOW() + INTERVAL '1 hour')`,
        [t1.id, primaryLineId[0] || null, operatorUserId]
      );
      if (labUserId) {
        await tx.query(
          `INSERT INTO operator_tasks (tenant_id, line_id, stage_name, title, task_type, assigned_user_id, due_at)
           VALUES ($1, NULL, 'Laboratoriya', 'Xom sut antibiotik va kislotalilik sinovi', 'LAB_SAMPLE', $2, NOW() + INTERVAL '2 hours')`,
          [t1.id, labUserId]
        );
      }
    }
  });

  return generated;
}

if (require.main === module) {
  seedDevRbacAccounts()
    .then(async (list) => {
      console.log('=== DEVELOPMENT RBAC TEST ACCOUNTS (NODE_ENV != production) ===');
      for (const acc of list) {
        console.log(`${acc.role.padEnd(14)} | email: ${acc.email.padEnd(23)} | login: ${acc.login.padEnd(15)} | password: ${acc.tempPassword}`);
      }
      await dbQuery('SELECT 1');
      await closeDb();
    })
    .catch(async (err) => {
      console.error('RBAC seed xatosi:', err);
      await closeDb();
      process.exit(1);
    });
}
