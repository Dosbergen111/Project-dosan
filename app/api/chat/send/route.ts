import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import type { PoolClient } from "pg";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Войдите, чтобы отправить сообщение." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("message" in body)
  ) {
    return Response.json({ error: "Введите сообщение." }, { status: 400 });
  }
  const { message } = body;
  if (
    typeof message !== "string" ||
    !message.trim() ||
    message.length > 500
  ) {
    return Response.json({ error: "Сообщение должно содержать от 1 до 500 символов." }, { status: 400 });
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const userResult = await client.query(
      "SELECT username, is_blocked FROM users WHERE id = $1 FOR UPDATE",
      [session.userId],
    );
    const user = userResult.rows[0] as
      | { username: string; is_blocked: boolean }
      | undefined;
    if (!user || user.is_blocked) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }

    const inserted = await client.query<{ id: number }>(
      "INSERT INTO globalchat (userid, username, message) VALUES ($1, $2, $3) RETURNING id",
      [session.userId, user.username, message.trim()],
    );
    await writeAuditLog(
      client,
      session.userId,
      "chat.message.send",
      "globalchat",
      String(inserted.rows[0].id),
      { length: message.trim().length },
    );
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Chat send rollback failed:", rollbackError);
      }
    }
    console.error("Chat send error:", error);
    return Response.json({ error: "Не удалось отправить сообщение." }, { status: 500 });
  } finally {
    client?.release();
  }
}
