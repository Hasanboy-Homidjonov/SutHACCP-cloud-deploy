import { dbQuery, type DbClient } from '@/db/client';

export interface AuditInput {
  tenantId: string | null;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  ipAddress?: string;
}

export async function writeAuditLog(input: AuditInput, client?: DbClient): Promise<void> {
  const exec = client
    ? (text: string, params: unknown[]) => client.query(text, params)
    : (text: string, params: unknown[]) => dbQuery(text, params);

  await exec(
    `INSERT INTO audit_logs (
       tenant_id, actor_user_id, actor_name, actor_role,
       action, entity_type, entity_id, previous_value, new_value, reason, ip_address
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)`,
    [
      input.tenantId,
      input.actorUserId,
      input.actorName,
      input.actorRole,
      input.action,
      input.entityType,
      input.entityId,
      input.previousValue !== undefined ? JSON.stringify(input.previousValue) : null,
      input.newValue !== undefined ? JSON.stringify(input.newValue) : null,
      input.reason ?? '',
      input.ipAddress ?? '',
    ]
  );
}
