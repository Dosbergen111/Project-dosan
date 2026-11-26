import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";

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
    !body.newPassword
  ) {
    return NextResponse.json({ error: "Проверьте введённые пароли." }, { status: 400 });
  }
  try {
    const result = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [session.userId],
    );
    const user = result.rows[0] as { password_hash: string } | undefined;
    if (!user) {
      return NextResponse.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    if (!(await bcrypt.compare(body.oldPassword, user.password_hash))) {
      return NextResponse.json({ error: "Текущий пароль указан неверно." }, { status: 401 });
    }

    const passwordHash = await bcrypt.hash(body.newPassword, 10);
    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
      passwordHash,
      session.userId,
    ]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Password change failed:", error);
    return NextResponse.json({ error: "Не удалось сменить пароль." }, { status: 500 });
  }
}
