import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';
import { ROLE_LABELS_UZ, normalizeRole } from '@/modules/auth/rbac';
import { sendAndRecordEmail } from '@/modules/onboarding/email';
import { notifyTenantTelegramAlert } from '@/modules/onboarding/telegram';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'tasks.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  const isRestrictedRole = auth.role === 'OPERATOR' || auth.role === 'LAB_STAFF';
  const tasks = await dbQuery(
    `SELECT t.id, t.line_id, l.code AS line_code, l.name AS line_name,
            t.stage_name, t.title, t.task_type, t.status, t.due_at, t.completed_at,
            t.completion_note, t.target_role, t.assigned_user_id,
            u.full_name AS assigned_user_name,
            cb.full_name AS created_by_name
     FROM operator_tasks t
     LEFT JOIN lines l ON l.id = t.line_id
     LEFT JOIN users u ON u.id = t.assigned_user_id
     LEFT JOIN users cb ON cb.id = t.created_by_user_id
     WHERE t.tenant_id = $1
       AND (
         $2::boolean = FALSE
         OR t.assigned_user_id = $3::uuid
         OR t.target_role = 'ALL'
         OR t.target_role = $5::text
         OR (
           t.assigned_user_id IS NULL
           AND (t.target_role = '' OR t.target_role IS NULL)
           AND (
             ($5::text = 'OPERATOR' AND ($4::uuid[] = '{}' OR t.line_id = ANY($4::uuid[])))
             OR ($5::text = 'LAB_STAFF' AND t.task_type = 'LAB_SAMPLE')
           )
         )
       )
     ORDER BY CASE WHEN t.status = 'PENDING' THEN 0 ELSE 1 END, t.due_at ASC
     LIMIT 100`,
    [auth.tenantId, isRestrictedRole, auth.userId, auth.assignedLineIds, auth.role]
  );

  return NextResponse.json({ tasks: tasks.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'tasks.assign');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as {
    kind?: 'TASK' | 'ALERT';
    title?: string;
    message?: string;
    lineId?: string | null;
    stageName?: string;
    taskType?: 'MONITORING' | 'SANITATION' | 'LAB_SAMPLE' | 'GENERAL';
    severity?: 'INFO' | 'WARNING' | 'CRITICAL';
    targetScope?: 'ALL' | 'ROLE' | 'USER';
    targetRole?: string;
    assignedUserId?: string | null;
    dueAt?: string | null;
    sendEmail?: boolean;
  };

  const title = (body.title || '').trim();
  const detail = (body.message || '').trim();
  if (!title) {
    return NextResponse.json({ error: 'Vazifa yoki ogohlantirish sarlavhasi majburiy' }, { status: 400 });
  }

  const kind = body.kind === 'ALERT' ? 'ALERT' : 'TASK';
  const severity: 'INFO' | 'WARNING' | 'CRITICAL' =
    body.severity === 'CRITICAL' || body.severity === 'WARNING' ? body.severity : 'INFO';

  // Determine targetScope cleanly (supports legacy callers passing assignedUserId / taskType directly)
  let targetScope: 'ALL' | 'ROLE' | 'USER' = body.targetScope || 'ROLE';
  if (body.assignedUserId && targetScope !== 'ALL') {
    targetScope = 'USER';
  }

  const defaultTaskType = body.taskType || 'MONITORING';
  let resolvedTargetRole = 'ALL';
  let assignedUserId: string | null = null;
  let assignedUserInfo: { full_name: string; email: string } | null = null;

  if (targetScope === 'USER') {
    if (!body.assignedUserId) {
      return NextResponse.json({ error: 'Xodimni tanlang' }, { status: 400 });
    }
    const uRes = await dbQuery<{ id: string; full_name: string; email: string; role: string }>(
      `SELECT u.id, u.full_name, u.email, m.role
       FROM tenant_memberships m
       JOIN users u ON u.id = m.user_id
       WHERE u.id = $1::uuid AND m.tenant_id = $2 AND m.status = 'ACTIVE' AND u.is_active = TRUE
       LIMIT 1`,
      [body.assignedUserId, auth.tenantId]
    );
    if (!uRes.rows[0]) {
      return NextResponse.json({ error: 'Tanlangan xodim korxonada topilmadi' }, { status: 404 });
    }
    assignedUserId = uRes.rows[0].id;
    assignedUserInfo = uRes.rows[0];
    resolvedTargetRole = normalizeRole(uRes.rows[0].role);
  } else if (targetScope === 'ROLE') {
    const requested = (body.targetRole || '').trim().toUpperCase();
    resolvedTargetRole = requested
      ? normalizeRole(requested)
      : defaultTaskType === 'LAB_SAMPLE'
        ? 'LAB_STAFF'
        : 'OPERATOR';
    if (resolvedTargetRole === 'AUDITOR') {
      return NextResponse.json(
        { error: 'Auditor (faqat o‘qish) roliga vazifa biriktirib bo‘lmaydi' },
        { status: 400 }
      );
    }
  } else {
    resolvedTargetRole = 'ALL';
  }

  const senderLabel = `${auth.fullName} (${ROLE_LABELS_UZ[auth.role] || auth.role})`;
  const notifBody = detail
    ? `${senderLabel}: ${title} — ${detail}`
    : `${senderLabel}: ${title}${body.stageName ? ` (${body.stageName.trim()})` : ''}`;

  let createdTaskId: string | null = null;
  if (kind === 'TASK') {
    const taskRes = await dbQuery<{ id: string }>(
      `INSERT INTO operator_tasks (
         tenant_id, line_id, stage_name, title, task_type,
         assigned_user_id, target_role, created_by_user_id, due_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, NOW() + INTERVAL '2 hours'))
       RETURNING id`,
      [
        auth.tenantId,
        body.lineId || null,
        (body.stageName || '').trim(),
        title,
        defaultTaskType,
        assignedUserId,
        resolvedTargetRole,
        auth.userId,
        body.dueAt || null,
      ]
    );
    createdTaskId = taskRes.rows[0].id;
  }

  const notifRes = await dbQuery<{ id: string }>(
    `INSERT INTO notifications (
       tenant_id, user_id, target_role, severity, title, body,
       entity_type, entity_id, created_by_name, created_by_role
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      auth.tenantId,
      assignedUserId,
      resolvedTargetRole,
      kind === 'ALERT' ? severity : 'INFO',
      kind === 'ALERT' ? `Ogohlantirish: ${title}` : 'Yangi vazifa biriktirildi',
      notifBody,
      kind === 'TASK' ? 'operator_task' : 'announcement',
      createdTaskId || '',
      auth.fullName,
      ROLE_LABELS_UZ[auth.role] || auth.role,
    ]
  );

  // Optionally email targeted recipient(s) outside transaction in small parallel batches
  let emailedCount = 0;
  if (body.sendEmail || severity === 'CRITICAL') {
    const recipientsRes =
      targetScope === 'USER' && assignedUserInfo
        ? { rows: [{ id: assignedUserId, full_name: assignedUserInfo.full_name, email: assignedUserInfo.email }] }
        : await dbQuery<{ id: string; full_name: string; email: string }>(
            `SELECT u.id, u.full_name, u.email
             FROM tenant_memberships m
             JOIN users u ON u.id = m.user_id
             WHERE m.tenant_id = $1 AND m.status = 'ACTIVE' AND u.is_active = TRUE
               AND m.role NOT IN ('SUPER_ADMIN', 'PLATFORM_ADMIN', 'AUDITOR')
               AND ($2::text = 'ALL' OR m.role = $2::text)
               AND u.email LIKE '%@%'
             ORDER BY u.full_name ASC
             LIMIT 100`,
            [auth.tenantId, resolvedTargetRole]
          );

    const validRecipients = recipientsRes.rows.filter((r) => r.email?.includes('@'));
    for (let i = 0; i < validRecipients.length; i += 5) {
      const chunk = validRecipients.slice(i, i + 5);
      await Promise.all(
        chunk.map(async (rec) => {
          await sendAndRecordEmail(null, {
            tenantId: auth.tenantId,
            recipientUserId: rec.id,
            recipientEmail: rec.email,
            recipientName: rec.full_name,
            subject: `SutHACCP IoT — ${kind === 'ALERT' ? 'Muhim ogohlantirish' : 'Yangi vazifa'}: ${title}`,
            loginPreview: rec.email,
            messageBody: notifBody,
          });
          emailedCount += 1;
        })
      );
    }
  }

  if (severity === 'CRITICAL' || severity === 'WARNING') {
    void notifyTenantTelegramAlert(auth.tenantId, {
      severity,
      title: kind === 'ALERT' ? title : `Yangi vazifa: ${title}`,
      body: notifBody,
    }).catch(() => undefined);
  }

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: kind === 'ALERT' ? 'ALERT_BROADCAST' : 'TASK_ASSIGNED',
    entityType: kind === 'TASK' ? 'operator_task' : 'notification',
    entityId: createdTaskId || notifRes.rows[0].id,
    newValue: { kind, title, targetScope, targetRole: resolvedTargetRole, assignedUserId, severity, emailedCount },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json(
    { ok: true, id: createdTaskId || notifRes.rows[0].id, emailedCount },
    { status: 201 }
  );
}

export async function PATCH(req: Request) {
  const check = await requireApiAuth(req, 'tasks.complete');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json()) as { taskId?: string; note?: string };
  if (!body.taskId) {
    return NextResponse.json({ error: 'Vazifa ID majburiy' }, { status: 400 });
  }

  const existing = await dbQuery<{
    id: string;
    title: string;
    line_id: string | null;
    assigned_user_id: string | null;
    created_by_user_id: string | null;
  }>(
    `SELECT id, title, line_id, assigned_user_id, created_by_user_id
     FROM operator_tasks WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [body.taskId, auth.tenantId]
  );
  const task = existing.rows[0];
  if (!task) {
    return NextResponse.json({ error: 'Vazifa topilmadi' }, { status: 404 });
  }

  if (
    (auth.role === 'OPERATOR' || auth.role === 'LAB_STAFF') &&
    task.assigned_user_id &&
    task.assigned_user_id !== auth.userId
  ) {
    return NextResponse.json({ error: 'Bu vazifa boshqa xodimga biriktirilgan' }, { status: 403 });
  }

  await dbQuery(
    `UPDATE operator_tasks
     SET status = 'COMPLETED', completed_at = NOW(), completed_by = $1, completion_note = $2
     WHERE id = $3 AND tenant_id = $4`,
    [auth.userId, (body.note || '').trim(), body.taskId, auth.tenantId]
  );

  await dbQuery(
    `INSERT INTO notifications (
       tenant_id, user_id, target_role, severity, title, body, entity_type, entity_id, created_by_name, created_by_role
     )
     VALUES ($1, $2, $3, 'INFO', 'Vazifa bajarildi', $4, 'operator_task', $5, $6, $7)`,
    [
      auth.tenantId,
      task.created_by_user_id,
      task.created_by_user_id ? '' : 'HACCP_MANAGER',
      `${auth.fullName}: ${task.title}${body.note?.trim() ? ` — ${body.note.trim()}` : ''}`,
      body.taskId,
      auth.fullName,
      ROLE_LABELS_UZ[auth.role] || auth.role,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'TASK_COMPLETED',
    entityType: 'operator_task',
    entityId: body.taskId,
    reason: (body.note || '').trim(),
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
