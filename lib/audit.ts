import type { PoolClient } from "pg";

export async function writeAuditLog(
  client: PoolClient,
  actorId: number,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown>,
) {
  await client.query(
    `INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actorId, action, entity, entityId, JSON.stringify(details)],
  );
}
