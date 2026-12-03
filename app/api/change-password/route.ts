import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import type { PoolClient } from "pg";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Войдите, чтобы сменить пароль." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректный формат данных." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("oldPassword" in body) ||
    !("newPassword" in body) ||
    typeof body.oldPassword !== "string" ||
    !body.oldPassword ||
    typeof body.newPassword !== "string" ||
    body.newPassword.length < 8 ||
    new TextEncoder().encode(body.oldPassword).byteLength > 72 ||
    new TextEncoder().encode(body.newPassword).byteLength > 72
  ) {
    return NextResponse.json({ error: "Проверьте пароли: новый пароль должен содержать 8–72 байта UTF-8." }, { status: 400 });
  }
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      "SELECT password_hash, is_blocked FROM users WHERE id = $1 FOR UPDATE",
      [session.userId],
    );
    const user = result.rows[0] as { password_hash: string; is_blocked: boolean } | undefined;
    if (!user) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    if (user.is_blocked) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Этот аккаунт заблокирован." }, { status: 403 });
    }
    if (!(await bcrypt.compare(body.oldPassword, user.password_hash))) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Текущий пароль указан неверно." }, { status: 401 });
    }

    const passwordHash = await bcrypt.hash(body.newPassword, 10);
    await client.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
      passwordHash,
      session.userId,
    ]);
    await writeAuditLog(client, session.userId, "user.password.change", "user", String(session.userId), {});
    await client.query("COMMIT");
    return NextResponse.json({ success: true });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Password change rollback failed:", rollbackError);
      }
    }
    console.error("Password change failed:", error);
    return NextResponse.json({ error: "Не удалось сменить пароль." }, { status: 500 });
  } finally {
    client?.release();
  }
}
