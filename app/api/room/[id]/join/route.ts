import { getSession, SessionConfigurationError } from "@/lib/auth";
import { chargeEnergy, EnergyError } from "@/lib/energy";
import { pool } from "@/lib/db";
import { getRoomForUpdate, joinRoom, roomState } from "@/lib/rooms";
import type { PoolClient } from "pg";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[a-f0-9]{12}$/i.test(id)) {
    return Response.json({ error: "Некорректный код комнаты." }, { status: 400 });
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

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await getRoomForUpdate(client, id);
    if (!room) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Комната не найдена." }, { status: 404 });
    }
    if (room.status === "finished") {
      await client.query("ROLLBACK");
      return Response.json({ error: "Партия уже завершена." }, { status: 410 });
    }
    if (room.black) {
      await client.query("ROLLBACK");
      return Response.json({ error: "В комнате уже есть два игрока." }, { status: 409 });
    }

    let username = "Гость";
    let balance: { energy: number; isPremium: boolean; charged: boolean } | null = null;
    if (session) {
      balance = await chargeEnergy(
        client,
        session.userId,
        `online-join:${room.id}:${room.version}`,
        "online-join",
      );
      const user = await client.query<{ username: string }>(
        "SELECT username FROM users WHERE id = $1",
        [session.userId],
      );
      username = user.rows[0]?.username ?? username;
    }
    const joined = await joinRoom(client, room, session?.userId ?? null, username);
    await client.query("COMMIT");
    return Response.json({
      roomId: joined.room.id,
      playerToken: joined.player.token,
      color: joined.player.color,
      state: roomState(joined.room, joined.player.token),
      ...(balance ? { energy: balance.energy, isPremium: balance.isPremium } : {}),
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Room join rollback failed:", rollbackError);
      }
    }
    if (error instanceof EnergyError) {
      if (error.code === "EMPTY") {
        return Response.json({ error: "Недостаточно энергии.", energy: 0 }, { status: 402 });
      }
      if (error.code === "BLOCKED") {
        return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
      }
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "ROOM_FULL") {
      return Response.json({ error: "В комнате уже есть два игрока." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ROOM_FINISHED") {
      return Response.json({ error: "Партия уже завершена." }, { status: 410 });
    }
    console.error("Room join error:", error);
    return Response.json({ error: "Не удалось подключиться к комнате." }, { status: 500 });
  } finally {
    client?.release();
  }
}
