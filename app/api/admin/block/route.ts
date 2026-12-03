import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import type { PoolClient } from "pg";

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Укажите корректный статус пользователя." }, { status: 400 });
  }
  const { id, block } = body as Record<string, unknown>;
  const userId = Number(id);
  if (!Number.isSafeInteger(userId) || userId < 1 || typeof block !== "boolean") {
    return Response.json({ error: "Укажите корректный статус пользователя." }, { status: 400 });
  }
  if (userId === admin.userId && block) {
    return Response.json({ error: "Нельзя заблокировать собственный аккаунт." }, { status: 400 });
  }
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      "UPDATE users SET is_blocked = $1 WHERE id = $2 RETURNING id",
      [block, userId],
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    await writeAuditLog(client, admin.userId, block ? "user.block" : "user.unblock", "user", String(userId), { isBlocked: block });
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Admin block update rollback failed:", rollbackError);
      }
    }
    console.error("Admin block update error:", error);
    return Response.json({ error: "Не удалось изменить статус блокировки." }, { status: 500 });
  } finally {
    client?.release();
  }
}
