import type { PoolClient } from "pg";
import { writeAuditLog } from "@/lib/audit";

export async function writePuzzleAudit(
  client: PoolClient,
  actorId: number,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown>,
) {
  await writeAuditLog(client, actorId, action, entity, entityId, details);
}

export async function readJsonBody(request: Request): Promise<unknown | Response> {
  try {
    return await request.json();
  } catch {
    return Response.json({ error: "Некорректный JSON." }, { status: 400 });
  }
}

export function isJsonError(value: unknown): value is Response {
  return value instanceof Response;
}

export function validPuzzleId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(id);
}
