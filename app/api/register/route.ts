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
import { writeAuditLog } from "@/lib/audit";
import type { PoolClient } from "pg";

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }

  return typeof error.code === "string" ? error.code : undefined;
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || !("username" in body) || !("password" in body)) {
    return Response.json({ error: "Укажите имя пользователя и пароль." }, { status: 400 });
  }

  const { username, password } = body;
  if (typeof username !== "string") {
    return Response.json({ error: "Имя пользователя должно быть строкой.", field: "username" }, { status: 400 });
  }
  if (typeof password !== "string") {
    return Response.json({ error: "Пароль должен быть строкой.", field: "password" }, { status: 400 });
  }

  const normalizedUsername = username.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(normalizedUsername)) {
    return Response.json(
      { error: "Имя пользователя: от 3 до 20 символов, только латиница, цифры и _.", field: "username" },
      { status: 400 },
    );
  }
  if (password.length < 8) {
    return Response.json({ error: "Пароль должен содержать не менее 8 символов.", field: "password" }, { status: 400 });
  }
  if (new TextEncoder().encode(password).byteLength > 72) {
    return Response.json({ error: "Пароль не должен превышать 72 байта UTF-8.", field: "password" }, { status: 400 });
  }

  let client: PoolClient | undefined;
  try {
    if (!process.env.SESSION_SECRET) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO users (username, password_hash)
       VALUES ($1, $2)
       RETURNING id, username, elo, energy, role, is_premium`,
      [normalizedUsername, passwordHash],
    );
    const user = result.rows[0] as {
      id: number;
      username: string;
      elo: number;
      energy: number;
      role: string;
      is_premium: boolean;
    };
    await writeAuditLog(client, user.id, "user.register", "user", String(user.id), {});
    await client.query("COMMIT");
    const session = await createSessionToken(user.id);
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });

    return Response.json({ ...user, league: leagueForElo(user.elo) }, { status: 201 });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Registration rollback failed:", rollbackError);
      }
    }
    if (errorCode(error) === "23505") {
      return Response.json({ error: "Имя уже занято.", field: "username" }, { status: 409 });
    }
    if (error instanceof SessionConfigurationError) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    console.error("Registration error:", error);
    return Response.json({ error: "Не удалось завершить регистрацию." }, { status: 500 });
  } finally {
    client?.release();
  }
}
