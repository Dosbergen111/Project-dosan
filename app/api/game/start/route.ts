import { getSession, SessionConfigurationError } from "@/lib/auth";
import { chargeEnergy, EnergyError } from "@/lib/energy";
import { pool } from "@/lib/db";
import type { PoolClient } from "pg";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Некорректные данные запуска игры." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  if (
    (data.kind !== "computer" && data.kind !== "daily") ||
    (data.kind === "computer" && (
      typeof data.requestKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.requestKey)
    ))
  ) {
    return Response.json({ error: "Некорректные данные запуска игры." }, { status: 400 });
  }

  let session;
  try {
    session = await getSession();
  } catch (error) {
    if (error instanceof SessionConfigurationError) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    throw error;
  }
  if (!session) {
    return Response.json({ energy: null, isPremium: false, charged: false });
  }

  const kind = data.kind;
  const requestKey = kind === "daily"
    ? `daily:${new Date().toISOString().slice(0, 10)}`
    : `computer:${data.requestKey as string}`;
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const balance = await chargeEnergy(
      client,
      session.userId,
      requestKey,
      kind,
    );
    await client.query("COMMIT");
    return Response.json(balance);
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Game start rollback failed:", rollbackError);
      }
    }
    if (error instanceof EnergyError) {
      if (error.code === "EMPTY") {
        return Response.json({ error: "Недостаточно энергии.", energy: 0 }, { status: 402 });
      }
      if (error.code === "BLOCKED") {
        return Response.json({ error: "Этот аккаунт заблокирован." }, { status: 403 });
      }
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    console.error("Game start failed:", error);
    return Response.json({ error: "Не удалось начать игру." }, { status: 500 });
  } finally {
    client?.release();
  }
}
