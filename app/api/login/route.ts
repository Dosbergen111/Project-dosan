import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  SessionConfigurationError,
} from "@/lib/auth";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
import { regenerateEnergy } from "@/lib/energy";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("username" in body) ||
    !("password" in body) ||
    typeof body.username !== "string" ||
    typeof body.password !== "string" ||
    body.username.trim().length === 0 ||
    body.password.length === 0 ||
    new TextEncoder().encode(body.password).byteLength > 72
  ) {
    return Response.json(
      { error: "Укажите имя пользователя и пароль." },
      { status: 400 },
    );
  }

  try {
    const result = await pool.query(
      `SELECT id, username, password_hash, elo, role, is_blocked, is_premium
       FROM users WHERE username = $1`,
      [body.username.trim()],
    );
    const user = result.rows[0] as
      | {
          id: number;
          username: string;
          password_hash: string;
          elo: number;
          role: string;
          is_blocked: boolean;
          is_premium: boolean;
        }
      | undefined;

    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
      return Response.json({ error: "Неверное имя пользователя или пароль." }, { status: 401 });
    }
    if (user.is_blocked) {
      return Response.json({ error: "Этот аккаунт заблокирован." }, { status: 403 });
    }

    await regenerateEnergy(user.id);
    const energyResult = await pool.query(
      "SELECT energy FROM users WHERE id = $1",
      [user.id],
    );

    const session = await createSessionToken(user.id);
    const cookieStore = await cookies();
    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    } as const;
    cookieStore.set(SESSION_COOKIE_NAME, session, cookieOptions);
    return Response.json({
      id: user.id,
      username: user.username,
      elo: user.elo,
      energy: energyResult.rows[0].energy,
      role: user.role,
      is_premium: user.is_premium,
      league: leagueForElo(user.elo),
    });
  } catch (error) {
    if (error instanceof SessionConfigurationError) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    return Response.json({ error: "Не удалось выполнить вход." }, { status: 500 });
  }
}
