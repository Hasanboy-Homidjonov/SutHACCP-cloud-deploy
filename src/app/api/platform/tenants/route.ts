import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { dbQuery, withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { hashPassword } from '@/modules/auth/password';
import { writeAuditLog } from '@/modules/audit/service';
import {
  buildLoginHandle,
  buildOnboardingEmailContent,
  generateTempPassword,
  isSmtpConfigured,
  saveOnboardingFile,
  sendAndRecordEmail,
} from '@/modules/onboarding/email';
import { normalizeRole } from '@/modules/auth/rbac';
import {
  notifyTelegramApproved,
  notifyTelegramRejected,
} from '@/modules/onboarding/telegram';
import {
  validateCompanyName,
  validateDesiredLogin,
  validateEmail,
  validateInternationalPhone,
  validatePersonName,
  validateRegistrationPassword,
  validateStirCode,
} from '@/lib/validation/enterprise';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'platform:manage');
  if (!check.ok) return check.response;

  // Platform admin sees tenant registry, registration requests, and onboarding Email logs ONLY (never tenant production records - TZ 4.1)
  const tenants = await dbQuery(
    `SELECT id, name, slug, stir_code, email, phone, status, ownership_type, region, district,
            daily_capacity, planned_lines_info, planned_iot_count, products_json,
            certificate_file_name, timezone, retention_days, telegram_username, created_at
     FROM tenants ORDER BY created_at DESC LIMIT 100`
  );
  const requests = await dbQuery(
    `SELECT id, company_name, stir_code, contact_name, contact_phone, contact_email, notes,
            desired_login, telegram_chat_id, telegram_username, telegram_verified, telegram_lang, status, created_at
     FROM registration_requests ORDER BY created_at DESC LIMIT 50`
  );
  const emailOutbox = await dbQuery(
    `SELECT id, tenant_id, recipient_email, recipient_name, subject, login_preview, message_body, delivery_status, created_at
     FROM email_outbox ORDER BY created_at DESC LIMIT 25`
  );

  return NextResponse.json({
    tenants: tenants.rows,
    requests: requests.rows,
    emailOutbox: emailOutbox.rows,
    smtpConfigured: isSmtpConfigured(),
  });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'platform:manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const ctype = req.headers.get('content-type') || '';
    let name = '';
    let slugRaw = '';
    let stirCode = '';
    let ownershipType = 'MChJ';
    let region = '';
    let district = '';
    let legalAddress = '';
    let dailyCapacity = '';
    let plannedLinesInfo = '';
    let plannedIotCount = '';
    let products: string[] = [];
    let phone = '';
    let adminEmail = '';
    let adminLogin = '';
    let adminFullName = '';
    let adminPosition = 'Korxona direktori / HACCP rahbari';
    let adminRole: 'COMPANY_ADMIN' | 'DIRECTOR' | 'HACCP_MANAGER' = 'COMPANY_ADMIN';
    let adminPassword = '';
    let sendEmail = false;
    let sendEmailExplicit = false;
    let mustChangePassword = false;
    let mustChangeExplicit = false;
    let requestId: string | undefined;
    let certFile: File | null = null;

    if (ctype.includes('multipart/form-data')) {
      const fd = await req.formData();
      name = String(fd.get('name') || '').trim();
      slugRaw = String(fd.get('slug') || '').trim();
      stirCode = String(fd.get('stirCode') || '').trim();
      ownershipType = String(fd.get('ownershipType') || 'MChJ').trim();
      region = String(fd.get('region') || '').trim();
      district = String(fd.get('district') || '').trim();
      legalAddress = String(fd.get('legalAddress') || '').trim();
      dailyCapacity = String(fd.get('dailyCapacity') || '').trim();
      plannedLinesInfo = String(fd.get('plannedLinesInfo') || '').trim();
      plannedIotCount = String(fd.get('plannedIotCount') || '').trim();
      const rawProducts = String(fd.get('products') || '[]');
      try {
        products = JSON.parse(rawProducts) as string[];
      } catch {
        products = [];
      }
      phone = String(fd.get('phone') || '').trim();
      adminEmail = String(fd.get('adminEmail') || '').trim();
      adminLogin = String(fd.get('adminLogin') || '').trim();
      adminFullName = String(fd.get('adminFullName') || '').trim();
      adminPosition = String(fd.get('adminPosition') || adminPosition).trim();
      const rVal = String(fd.get('adminRole') || 'COMPANY_ADMIN');
      if (rVal === 'DIRECTOR' || rVal === 'HACCP_MANAGER' || rVal === 'COMPANY_ADMIN') adminRole = rVal;
      adminPassword = String(fd.get('adminPassword') || '');
      sendEmailExplicit = fd.has('sendEmail') || fd.has('sendSms');
      const rawSend = fd.has('sendEmail') ? fd.get('sendEmail') : fd.get('sendSms');
      sendEmail = rawSend === 'true' || rawSend === '1';
      mustChangeExplicit = fd.has('mustChangePassword');
      mustChangePassword = fd.get('mustChangePassword') === 'true' || fd.get('mustChangePassword') === '1';
      const reqIdStr = String(fd.get('requestId') || '').trim();
      requestId = reqIdStr || undefined;
      const f = fd.get('certificateFile');
      certFile = f instanceof File && f.size > 0 ? f : null;
    } else {
      const body = (await req.json()) as {
        name?: string;
        slug?: string;
        stirCode?: string;
        ownershipType?: string;
        region?: string;
        district?: string;
        legalAddress?: string;
        dailyCapacity?: string;
        plannedLinesInfo?: string;
        plannedIotCount?: string;
        products?: string[];
        phone?: string;
        adminEmail?: string;
        adminLogin?: string;
        adminFullName?: string;
        adminPosition?: string;
        adminRole?: 'COMPANY_ADMIN' | 'TENANT_ADMIN' | 'DIRECTOR' | 'HACCP_MANAGER';
        adminPassword?: string;
        sendEmail?: boolean;
        sendSms?: boolean;
        mustChangePassword?: boolean;
        requestId?: string;
      };
      name = (body.name || '').trim();
      slugRaw = (body.slug || '').trim();
      stirCode = (body.stirCode || '').trim();
      ownershipType = (body.ownershipType || 'MChJ').trim();
      region = (body.region || '').trim();
      district = (body.district || '').trim();
      legalAddress = (body.legalAddress || '').trim();
      dailyCapacity = (body.dailyCapacity || '').trim();
      plannedLinesInfo = (body.plannedLinesInfo || '').trim();
      plannedIotCount = (body.plannedIotCount || '').trim();
      products = Array.isArray(body.products) ? body.products : [];
      phone = (body.phone || '').trim();
      adminEmail = (body.adminEmail || '').trim();
      adminLogin = (body.adminLogin || '').trim();
      adminFullName = (body.adminFullName || '').trim();
      adminPosition = (body.adminPosition || adminPosition).trim();
      if (body.adminRole === 'DIRECTOR' || body.adminRole === 'HACCP_MANAGER' || body.adminRole === 'COMPANY_ADMIN') {
        adminRole = body.adminRole;
      }
      adminPassword = body.adminPassword || '';
      sendEmailExplicit = typeof body.sendEmail === 'boolean' || typeof body.sendSms === 'boolean';
      sendEmail = typeof body.sendEmail === 'boolean' ? body.sendEmail : Boolean(body.sendSms);
      mustChangeExplicit = typeof body.mustChangePassword === 'boolean';
      mustChangePassword = Boolean(body.mustChangePassword);
      requestId = body.requestId;
    }

    let reqPasswordHash = '';
    let reqDesiredLogin = '';
    let reqTelegramChatId = '';
    let reqTelegramUsername = '';

    if (requestId) {
      const reqLookup = await dbQuery<{
        status: string;
        company_name: string;
        stir_code: string;
        contact_name: string;
        contact_phone: string;
        contact_email: string;
        desired_login: string;
        password_hash: string;
        telegram_chat_id: string;
        telegram_username: string;
      }>(
        `SELECT status, company_name, stir_code, contact_name, contact_phone, contact_email,
                desired_login, password_hash, telegram_chat_id, telegram_username
         FROM registration_requests WHERE id = $1 LIMIT 1`,
        [requestId]
      );
      const reqRow = reqLookup.rows[0];
      if (!reqRow) {
        return NextResponse.json({ error: 'Ro‘yxatdan o‘tish so‘rovi topilmadi' }, { status: 404 });
      }
      if (reqRow.status !== 'PENDING') {
        return NextResponse.json({ error: 'Ushbu so‘rov allaqachon ko‘rib chiqilgan' }, { status: 409 });
      }
      if (!name) name = reqRow.company_name;
      if (!stirCode) stirCode = reqRow.stir_code;
      if (!phone && reqRow.contact_phone) phone = reqRow.contact_phone.trim();
      if (!adminFullName && reqRow.contact_name) adminFullName = reqRow.contact_name.trim();
      if (!adminEmail && reqRow.contact_email) adminEmail = reqRow.contact_email.trim();
      reqDesiredLogin = (reqRow.desired_login || '').trim().toLowerCase();
      reqPasswordHash = reqRow.password_hash || '';
      reqTelegramChatId = (reqRow.telegram_chat_id || '').trim();
      reqTelegramUsername = (reqRow.telegram_username || '').trim();
      if (!adminLogin && reqDesiredLogin) adminLogin = reqDesiredLogin;
      if (!sendEmailExplicit && adminEmail) {
        sendEmail = true;
      }
      if (!mustChangeExplicit) {
        mustChangePassword = reqPasswordHash ? false : sendEmail;
      }
    }

    const cNameCheck = validateCompanyName(name);
    if (!cNameCheck.valid) {
      return NextResponse.json({ error: cNameCheck.error }, { status: 422 });
    }
    const stirCheck = validateStirCode(stirCode);
    if (!stirCheck.valid) {
      return NextResponse.json({ error: stirCheck.error }, { status: 422 });
    }
    const emailCheck = validateEmail(adminEmail, true);
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 422 });
    }
    if (adminFullName) {
      const personCheck = validatePersonName(adminFullName);
      if (!personCheck.valid) {
        return NextResponse.json({ error: personCheck.error }, { status: 422 });
      }
      adminFullName = personCheck.sanitized;
    }
    if (phone) {
      const phoneCheck = validateInternationalPhone(phone, 'UZ', false);
      if (!phoneCheck.valid) {
        return NextResponse.json({ error: phoneCheck.error }, { status: 422 });
      }
      phone = phoneCheck.sanitized;
    }
    if (adminLogin && !reqDesiredLogin) {
      const loginCheck = validateDesiredLogin(adminLogin);
      if (!loginCheck.valid) {
        return NextResponse.json({ error: loginCheck.error }, { status: 422 });
      }
      adminLogin = loginCheck.sanitized;
    }
    if (adminPassword) {
      const passCheck = validateRegistrationPassword(adminPassword);
      if (!passCheck.valid) {
        return NextResponse.json({ error: passCheck.error }, { status: 422 });
      }
    }
    name = cNameCheck.sanitized;
    stirCode = stirCheck.sanitized;
    adminEmail = emailCheck.sanitized;

    const dupTenant = await dbQuery<{ id: string }>(
      `SELECT id FROM tenants WHERE stir_code = $1 LIMIT 1`,
      [stirCode]
    );
    if (dupTenant.rows[0]) {
      return NextResponse.json(
        { error: 'Ushbu STIR raqami bilan korxona allaqachon ro‘yxatdan o‘tgan.' },
        { status: 409 }
      );
    }

    const slug =
      (slugRaw || name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48) || 'korxona';

    const normalizedEmail = adminEmail.toLowerCase();
    const dupEmail = await dbQuery<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [normalizedEmail]
    );
    if (dupEmail.rows[0]) {
      return NextResponse.json(
        { error: 'Ushbu mas’ul shaxs email manzili bilan tizimda allaqachon foydalanuvchi mavjud.' },
        { status: 409 }
      );
    }

    let normalizedLogin = (adminLogin || buildLoginHandle(adminFullName || name, stirCode.slice(-4)))
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '') || `admin_${stirCode.slice(-4)}`;
    const dupLogin = await dbQuery<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(login) = $1 LIMIT 1`,
      [normalizedLogin]
    );
    if (dupLogin.rows[0]) {
      if (adminLogin) {
        return NextResponse.json(
          { error: 'Tanlangan login bilan foydalanuvchi tizimda allaqon ro‘yxatdan o‘tgan.' },
          { status: 409 }
        );
      }
      normalizedLogin = `${normalizedLogin}_${crypto.randomInt(10, 99)}`;
    }

    const uploadedCert = await saveOnboardingFile(certFile, 'tenant-cert');
    const usedApplicantPassword = Boolean(reqPasswordHash && !adminPassword);
    const finalTempPassword = usedApplicantPassword
      ? ''
      : adminPassword || (sendEmail || mustChangePassword ? generateTempPassword() : 'Haccp2026!');
    const finalPasswordHash = usedApplicantPassword ? reqPasswordHash : hashPassword(finalTempPassword);

    const created = await withTransaction(async (tx) => {
      const tRes = await tx.query<{ id: string }>(
        `INSERT INTO tenants (
           name, slug, stir_code, legal_address, phone, email, status,
           ownership_type, region, district, daily_capacity, planned_lines_info,
           planned_iot_count, products_json, certificate_file_path, certificate_file_name,
           telegram_chat_id, telegram_username
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17)
         RETURNING id`,
        [
          name,
          `${slug}-${Date.now().toString(36)}`,
          stirCode,
          [region, district, legalAddress].filter(Boolean).join(', '),
          phone,
          normalizedEmail,
          ownershipType,
          region,
          district,
          dailyCapacity,
          plannedLinesInfo,
          plannedIotCount,
          JSON.stringify(products),
          uploadedCert.path,
          uploadedCert.name,
          reqTelegramChatId,
          reqTelegramUsername,
        ]
      );
      const tenantId = tRes.rows[0].id;

      const sRes = await tx.query<{ id: string }>(
        `INSERT INTO sites (tenant_id, name, address, site_type)
         VALUES ($1, 'Asosiy ishlab chiqarish sexi', $2, 'Asosiy zavod') RETURNING id`,
        [tenantId, [region, district, legalAddress].filter(Boolean).join(', ')]
      );
      const siteId = sRes.rows[0].id;

      await tx.query(
        `INSERT INTO lines (tenant_id, site_id, name, code)
         VALUES ($1, $2, '1-liniya: Pasterizatsiyalangan sut', 'L1-SUT'),
                ($1, $2, '2-liniya: Fermentatsiya (Qatiq/Kefir/Yogurt)', 'L2-FERMENT')`,
        [tenantId, siteId]
      );

      const uRes = await tx.query<{ id: string }>(
        `INSERT INTO users (
           email, login, full_name, phone, password_hash, position_title, must_change_password
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          normalizedEmail,
          normalizedLogin,
          adminFullName || 'Korxona administratori',
          phone,
          finalPasswordHash,
          adminPosition,
          mustChangePassword,
        ]
      );
      const userId = uRes.rows[0].id;

      await tx.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, role, status)
         VALUES ($1, $2, $3, 'ACTIVE')`,
        [tenantId, userId, normalizeRole(adminRole)]
      );

      if (requestId) {
        const upReq = await tx.query<{ id: string }>(
          `UPDATE registration_requests
           SET status = 'APPROVED', reviewed_by = $1, reviewed_at = NOW()
           WHERE id = $2 AND status = 'PENDING'
           RETURNING id`,
          [auth.userId, requestId]
        );
        if (!upReq.rows[0]) {
          throw new Error('Ushbu so‘rov allaqachon tasdiqlangan');
        }
      }

      await writeAuditLog(
        {
          tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'TENANT_CREATED',
          entityType: 'tenant',
          entityId: tenantId,
          newValue: {
            name,
            stirCode,
            adminLogin: normalizedLogin,
            sendEmail,
            mustChangePassword,
            usedApplicantPassword,
            telegramNotified: Boolean(reqTelegramChatId),
          },
          ipAddress: getClientIp(req),
        },
        tx
      );

      return {
        tenantId,
        adminUserId: userId,
        adminLogin: normalizedLogin,
        adminEmail: normalizedEmail,
        tempPassword: finalTempPassword,
        usedApplicantPassword,
        phone,
      };
    });

    let emailPreview = '';
    let emailDeliveryStatus: 'SENT_SMTP' | 'SENT_LOGGED' | '' = '';
    let emailDeliveryError = '';
    if (sendEmail && normalizedEmail) {
      const em = buildOnboardingEmailContent({
        fullName: adminFullName || 'Korxona administratori',
        tenantName: name,
        roleTitle: adminPosition,
        login: created.adminLogin,
        password: created.tempPassword,
        usedSelfPassword: created.usedApplicantPassword,
        mustChangePassword,
      });
      emailPreview = em.bodyText;
      const sentRec = await sendAndRecordEmail(null, {
        tenantId: created.tenantId,
        recipientUserId: created.adminUserId,
        recipientEmail: normalizedEmail,
        recipientName: adminFullName || 'Korxona administratori',
        subject: em.subject,
        loginPreview: created.adminLogin,
        messageBody: em.bodyText,
        storedBody: em.maskedText,
      });
      emailDeliveryStatus = sentRec.deliveryStatus;
      emailDeliveryError = sentRec.deliveryError || '';
    }

    let telegramSent = false;
    if (reqTelegramChatId) {
      telegramSent = await notifyTelegramApproved(reqTelegramChatId, {
        adminFullName: adminFullName || 'Korxona administratori',
        companyName: name,
        login: created.adminLogin,
        tempPassword: created.tempPassword,
        usedApplicantPassword: created.usedApplicantPassword,
      });
    }

    return NextResponse.json(
      {
        ok: true,
        ...created,
        emailPreview,
        emailDeliveryStatus,
        emailDeliveryError,
        smtpConfigured: isSmtpConfigured(),
        telegramSent,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Korxona yaratishda xatolik' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const check = await requireApiAuth(req, 'platform:manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    requestId?: string;
    status?: 'REJECTED' | 'PENDING';
    reason?: string;
  };
  if (!body.requestId || !body.status || !['REJECTED', 'PENDING'].includes(body.status)) {
    return NextResponse.json({ error: 'So‘rov ID va holati majburiy' }, { status: 400 });
  }

  const res = await dbQuery<{
    id: string;
    company_name: string;
    contact_name: string;
    contact_phone: string;
    contact_email: string;
    telegram_chat_id: string;
  }>(
    `UPDATE registration_requests
     SET status = $1, reviewed_by = $2, reviewed_at = NOW()
     WHERE id = $3
     RETURNING id, company_name, contact_name, contact_phone, contact_email, telegram_chat_id`,
    [body.status, auth.userId, body.requestId]
  );
  const reqRow = res.rows[0];
  if (!reqRow) {
    return NextResponse.json({ error: 'So‘rov topilmadi' }, { status: 404 });
  }

  let emailPreview = '';
  let emailDeliveryStatus = '';
  let telegramSent = false;
  if (body.status === 'REJECTED') {
    const reasonSuffix = body.reason?.trim() ? ` Sabab: ${body.reason.trim()}.` : '';
    if (reqRow.contact_email?.trim()) {
      emailPreview =
        `Assalomu alaykum, ${reqRow.contact_name}! '${reqRow.company_name}' korxonasining SutHACCP IoT platformasiga ro‘yxatdan o‘tish so‘rovi rad etildi.${reasonSuffix} ` +
        `Qo‘shimcha ma’lumot uchun platforma ma’muriyatiga murojaat qiling.`;
      const sentRec = await sendAndRecordEmail(null, {
        tenantId: null,
        recipientUserId: null,
        recipientEmail: reqRow.contact_email.trim(),
        recipientName: reqRow.contact_name,
        subject: `SutHACCP IoT — '${reqRow.company_name}' ro‘yxatdan o‘tish natijasi`,
        loginPreview: reqRow.contact_email,
        messageBody: emailPreview,
      });
      emailDeliveryStatus = sentRec.deliveryStatus;
    }
    if (reqRow.telegram_chat_id?.trim()) {
      telegramSent = await notifyTelegramRejected(reqRow.telegram_chat_id.trim(), {
        contactName: reqRow.contact_name,
        companyName: reqRow.company_name,
        reason: body.reason,
      });
    }
  }

  await writeAuditLog({
    tenantId: null,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'TENANT_REGISTRATION_REVIEWED',
    entityType: 'registration_request',
    entityId: body.requestId,
    reason: body.reason?.trim() || '',
    newValue: { status: body.status, emailSent: Boolean(emailPreview), emailDeliveryStatus, telegramSent },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({
    ok: true,
    emailPreview,
    emailDeliveryStatus,
    smtpConfigured: isSmtpConfigured(),
    telegramSent,
    email: reqRow.contact_email || '',
    phone: reqRow.contact_phone || '',
  });
}
