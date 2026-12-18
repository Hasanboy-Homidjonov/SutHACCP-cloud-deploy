import { NextResponse } from 'next/server';
import { dbQuery, withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { hashPassword } from '@/modules/auth/password';
import { writeAuditLog } from '@/modules/audit/service';
import { ROLE_LABELS_UZ, normalizeRole, type Role } from '@/modules/auth/rbac';
import {
  validateDesiredLogin,
  validateEmail,
  validateInternationalPhone,
  validatePersonName,
  validateRegistrationPassword,
} from '@/lib/validation/enterprise';
import {
  buildLoginHandle,
  buildOnboardingEmailContent,
  generateTempPassword,
  isSmtpConfigured,
  saveOnboardingFile,
  sendAndRecordEmail,
} from '@/modules/onboarding/email';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'users:manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  const res = await dbQuery(
    `SELECT u.id, u.email, u.login, u.full_name, u.first_name, u.last_name, u.middle_name,
            u.phone, u.jshshir, u.position_title, u.shift_name, u.hired_date::text,
            u.contract_file_name, u.medical_file_name, u.must_change_password,
            u.mfa_enabled, u.is_active,
            m.role, m.assigned_line_ids, m.assigned_stage, m.audit_starts_at,
            m.access_expires_at, m.audit_scope, m.status AS membership_status, m.created_at
     FROM tenant_memberships m
     JOIN users u ON u.id = m.user_id
     WHERE m.tenant_id = $1
       AND m.role NOT IN ('SUPER_ADMIN', 'PLATFORM_ADMIN')
       AND COALESCE(u.is_platform_admin, FALSE) = FALSE
     ORDER BY m.created_at ASC
     LIMIT 200`,
    [auth.tenantId]
  );

  const emailOutbox = await dbQuery(
    `SELECT id, recipient_email, recipient_name, subject, login_preview, message_body, delivery_status, created_at
     FROM email_outbox
     WHERE tenant_id = $1
     ORDER BY created_at DESC
     LIMIT 25`,
    [auth.tenantId]
  );

  return NextResponse.json({
    users: res.rows,
    emailOutbox: emailOutbox.rows,
    smtpConfigured: isSmtpConfigured(),
  });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'users.create');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const ctype = req.headers.get('content-type') || '';
    let firstName = '';
    let lastName = '';
    let middleName = '';
    let fullName = '';
    let email = '';
    let login = '';
    let phone = '';
    let jshshir = '';
    let positionTitle = '';
    let shiftName = '';
    let hiredDate: string | null = null;
    let role = '';
    let assignedLineIds: string[] = [];
    let assignedStage = '';
    let auditStartsAt: string | null = null;
    let accessExpiresAt: string | null = null;
    let auditScope = '';
    let mfaEnabled = false;
    let password = '';
    let sendEmail = true;
    let mustChangePassword = false;
    let contractFile: File | null = null;
    let medicalFile: File | null = null;

    if (ctype.includes('multipart/form-data')) {
      const fd = await req.formData();
      firstName = String(fd.get('firstName') || '').trim();
      lastName = String(fd.get('lastName') || '').trim();
      middleName = String(fd.get('middleName') || '').trim();
      fullName =
        String(fd.get('fullName') || '').trim() ||
        [lastName, firstName, middleName].filter(Boolean).join(' ');
      email = String(fd.get('email') || '').trim();
      login = String(fd.get('login') || '').trim();
      phone = String(fd.get('phone') || '').trim();
      jshshir = String(fd.get('jshshir') || '').trim();
      positionTitle = String(fd.get('positionTitle') || '').trim();
      shiftName = String(fd.get('shiftName') || '').trim();
      hiredDate = String(fd.get('hiredDate') || '').trim() || null;
      role = String(fd.get('role') || '').trim();
      const rawLines = String(fd.get('assignedLineIds') || '[]');
      try {
        assignedLineIds = JSON.parse(rawLines) as string[];
      } catch {
        assignedLineIds = [];
      }
      accessExpiresAt = String(fd.get('accessExpiresAt') || '').trim() || null;
      mfaEnabled = fd.get('mfaEnabled') === 'true' || fd.get('mfaEnabled') === '1';
      password = String(fd.get('password') || '');
      if (fd.has('sendEmail')) {
        sendEmail = fd.get('sendEmail') === 'true' || fd.get('sendEmail') === '1';
      } else if (fd.has('sendSms')) {
        sendEmail = fd.get('sendSms') === 'true' || fd.get('sendSms') === '1';
      }
      mustChangePassword = fd.get('mustChangePassword') === 'true' || fd.get('mustChangePassword') === '1';
      const cf = fd.get('contractFile');
      const mf = fd.get('medicalFile');
      contractFile = cf instanceof File && cf.size > 0 ? cf : null;
      medicalFile = mf instanceof File && mf.size > 0 ? mf : null;
    } else {
      const body = (await req.json()) as {
        email?: string;
        login?: string;
        fullName?: string;
        firstName?: string;
        lastName?: string;
        middleName?: string;
        phone?: string;
        jshshir?: string;
        positionTitle?: string;
        shiftName?: string;
        hiredDate?: string | null;
        password?: string;
        role?: string;
        assignedLineIds?: string[];
        accessExpiresAt?: string | null;
        mfaEnabled?: boolean;
        sendEmail?: boolean;
        sendSms?: boolean;
        mustChangePassword?: boolean;
      };
      firstName = (body.firstName || '').trim();
      lastName = (body.lastName || '').trim();
      middleName = (body.middleName || '').trim();
      fullName =
        (body.fullName || '').trim() ||
        [lastName, firstName, middleName].filter(Boolean).join(' ');
      email = (body.email || '').trim();
      login = (body.login || '').trim();
      phone = (body.phone || '').trim();
      jshshir = (body.jshshir || '').trim();
      positionTitle = (body.positionTitle || '').trim();
      shiftName = (body.shiftName || '').trim();
      hiredDate = body.hiredDate || null;
      role = (body.role || '').trim();
      assignedLineIds = body.assignedLineIds || [];
      assignedStage = String((body as { assignedStage?: string }).assignedStage || '');
      auditStartsAt = (body as { auditStartsAt?: string | null }).auditStartsAt || null;
      accessExpiresAt = body.accessExpiresAt || null;
      auditScope = String((body as { auditScope?: string }).auditScope || '');
      mfaEnabled = Boolean(body.mfaEnabled);
      password = body.password || '';
      if (typeof body.sendEmail === 'boolean') {
        sendEmail = body.sendEmail;
      } else if (typeof body.sendSms === 'boolean') {
        sendEmail = body.sendSms;
      } else {
        sendEmail = Boolean(email);
      }
      mustChangePassword = Boolean(body.mustChangePassword);
    }

    const rawRoleUpper = role.toUpperCase().trim();
    if (rawRoleUpper === 'SUPER_ADMIN' || rawRoleUpper === 'PLATFORM_ADMIN') {
      return NextResponse.json(
        { error: 'Korxona administratori SUPER_ADMIN rolini bera olmaydi' },
        { status: 403 }
      );
    }
    const allowedRoles = [
      'COMPANY_ADMIN',
      'TENANT_ADMIN',
      'DIRECTOR',
      'HACCP_MANAGER',
      'TECHNOLOGIST',
      'LAB_STAFF',
      'OPERATOR',
      'AUDITOR',
    ];
    if (!fullName || !role || !allowedRoles.includes(rawRoleUpper)) {
      return NextResponse.json(
        { error: 'Xodim F.I.Sh. va ruxsat etilgan rol majburiy' },
        { status: 400 }
      );
    }
    const canonicalRole = normalizeRole(rawRoleUpper);
    const nameCheck = validatePersonName(fullName);
    if (!nameCheck.valid) {
      return NextResponse.json({ error: nameCheck.error }, { status: 422 });
    }
    fullName = nameCheck.sanitized;
    if (phone) {
      const phoneCheck = validateInternationalPhone(phone, 'UZ', false);
      if (!phoneCheck.valid) {
        return NextResponse.json({ error: phoneCheck.error }, { status: 422 });
      }
      phone = phoneCheck.sanitized;
    }
    if (email) {
      const emailCheck = validateEmail(email, true);
      if (!emailCheck.valid) {
        return NextResponse.json({ error: emailCheck.error }, { status: 422 });
      }
      email = emailCheck.sanitized;
    }

    if (login) {
      const loginCheck = validateDesiredLogin(login);
      if (!loginCheck.valid) {
        return NextResponse.json({ error: loginCheck.error }, { status: 422 });
      }
      login = loginCheck.sanitized;
    }
    if (password) {
      const passCheck = validateRegistrationPassword(password);
      if (!passCheck.valid) {
        return NextResponse.json({ error: passCheck.error }, { status: 422 });
      }
    }

    const normalizedLogin = (login || buildLoginHandle(firstName || fullName.split(' ')[0])).toLowerCase();
    const normalizedEmail = (email || `${normalizedLogin}@suthaccp.local`).toLowerCase();

    const dupUser = await dbQuery<{ id: string; login: string; email: string }>(
      `SELECT id, login, email FROM users WHERE LOWER(login) = $1 OR LOWER(email) = $2 LIMIT 1`,
      [normalizedLogin, normalizedEmail]
    );
    if (dupUser.rows[0]) {
      const msg =
        dupUser.rows[0].login.toLowerCase() === normalizedLogin
          ? 'Ushbu login bilan foydalanuvchi tizimda allaqachon mavjud. Boshqa login kiriting.'
          : 'Ushbu email manzili bilan foydalanuvchi tizimda allaqachon mavjud.';
      return NextResponse.json({ error: msg }, { status: 409 });
    }

    if (assignedLineIds.length > 0) {
      const lineVerify = await dbQuery<{ id: string }>(
        `SELECT id FROM lines WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
        [auth.tenantId, assignedLineIds]
      );
      if (lineVerify.rows.length !== assignedLineIds.length) {
        return NextResponse.json({ error: 'Biriktirilgan liniya korxonada topilmadi' }, { status: 400 });
      }
    }

    const finalTempPassword = password || generateTempPassword();

    const savedContract = await saveOnboardingFile(contractFile, 'contract');
    const savedMedical = await saveOnboardingFile(medicalFile, 'medical');

    const created = await withTransaction(async (tx) => {
      const uRes = await tx.query<{ id: string }>(
        `INSERT INTO users (
           email, login, full_name, first_name, last_name, middle_name,
           phone, jshshir, position_title, shift_name, hired_date,
           contract_file_path, contract_file_name, medical_file_path, medical_file_name,
           password_hash, mfa_enabled, mfa_code_hint, must_change_password
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12, $13, $14, $15, $16, $17, $18, $19)
         RETURNING id`,
        [
          normalizedEmail,
          normalizedLogin,
          fullName,
          firstName,
          lastName,
          middleName,
          phone,
          jshshir,
          positionTitle,
          shiftName,
          hiredDate,
          savedContract.path,
          savedContract.name,
          savedMedical.path,
          savedMedical.name,
          hashPassword(finalTempPassword),
          mfaEnabled,
          mfaEnabled ? '202600' : null,
          mustChangePassword,
        ]
      );
      const uid = uRes.rows[0].id;

      await tx.query(
        `INSERT INTO tenant_memberships (
           tenant_id, user_id, role, assigned_line_ids, assigned_stage,
           audit_starts_at, access_expires_at, audit_scope, status
         )
         VALUES ($1, $2, $3, $4::uuid[], $5, $6::timestamptz, $7::timestamptz, $8, 'ACTIVE')`,
        [
          auth.tenantId,
          uid,
          canonicalRole,
          assignedLineIds,
          assignedStage,
          auditStartsAt,
          accessExpiresAt,
          auditScope,
        ]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'USER_INVITED',
          entityType: 'user',
          entityId: uid,
          newValue: {
            login: normalizedLogin,
            email: normalizedEmail,
            role: canonicalRole,
            positionTitle,
            sendEmail: Boolean(sendEmail && normalizedEmail.includes('@')),
            mustChangePassword,
          },
          ipAddress: getClientIp(req),
        },
        tx
      );

      return {
        id: uid,
        login: normalizedLogin,
        email: normalizedEmail,
        tempPassword: finalTempPassword,
      };
    });

    let emailPreview = '';
    let emailDeliveryStatus: 'SENT_SMTP' | 'SENT_LOGGED' | '' = '';
    let emailDeliveryError = '';
    if (sendEmail && normalizedEmail.includes('@')) {
      const roleLabel = ROLE_LABELS_UZ[canonicalRole] ?? canonicalRole;
      const em = buildOnboardingEmailContent({
        fullName,
        tenantName: auth.tenantName,
        roleTitle: roleLabel,
        login: created.login,
        password: created.tempPassword,
        mustChangePassword,
      });
      emailPreview = em.bodyText;
      const sentRec = await sendAndRecordEmail(null, {
        tenantId: auth.tenantId,
        recipientUserId: created.id,
        recipientEmail: normalizedEmail,
        recipientName: fullName,
        subject: em.subject,
        loginPreview: created.login,
        messageBody: em.bodyText,
        storedBody: em.maskedText,
      });
      emailDeliveryStatus = sentRec.deliveryStatus;
      emailDeliveryError = sentRec.deliveryError || '';
    }

    return NextResponse.json(
      {
        ok: true,
        ...created,
        emailPreview,
        emailDeliveryStatus,
        emailDeliveryError,
        smtpConfigured: isSmtpConfigured(),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Foydalanuvchi qo‘shishda xatolik' },
      { status: 400 }
    );
  }
}
