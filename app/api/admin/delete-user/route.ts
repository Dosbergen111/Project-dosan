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
    return Response.json({ error: "Укажите пользователя для удаления." }, { status: 400 });
  }
  const { id } = body as Record<string, unknown>;
  const userId = Number(id);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return Response.json({ error: "Некорректный ID пользователя." }, { status: 400 });
  }
  if (userId === admin.userId) {
    return Response.json({ error: "Нельзя удалить собственный аккаунт администратора." }, { status: 400 });
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query<{ id: number; username: string }>(
      "DELETE FROM users WHERE id = $1 RETURNING id, username",
      [userId],
    );
    const deleted = result.rows[0];
    if (!deleted) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    await writeAuditLog(client, admin.userId, "user.delete", "user", String(userId), {
      username: deleted.username,
    });
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Admin delete user rollback failed:", rollbackError);
      }
    }
    console.error("Admin delete user error:", error);
    return Response.json({ error: "Не удалось удалить пользователя." }, { status: 500 });
  } finally {
    client?.release();
  }
}