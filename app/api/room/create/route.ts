import { getSession, SessionConfigurationError } from "@/lib/auth";
import { chargeEnergy, EnergyError } from "@/lib/energy";
import { pool } from "@/lib/db";
import { createRoom, roomState } from "@/lib/rooms";
import type { PoolClient } from "pg";

export async function POST() {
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
    let username = "Гость";
    let balance: { energy: number; isPremium: boolean; charged: boolean } | null = null;
    if (session) {
      const room = await createRoom(client, session.userId, username);
      balance = await chargeEnergy(client, session.userId, `online-create:${room.id}`, "online-create");
      const result = await client.query<{ username: string }>(
        "SELECT username FROM users WHERE id = $1",
        [session.userId],
      );
      username = result.rows[0]?.username ?? username;
      if (username !== room.white.username) {
        await client.query(
          "UPDATE online_rooms SET white_username = $1 WHERE code = $2",
          [username, room.id],
        );
        room.white.username = username;
      }
      await client.query("COMMIT");
      return Response.json({
        roomId: room.id,
        playerToken: room.white.token,
        color: "white",
        joinUrl: `/online?room=${encodeURIComponent(room.id)}`,
        state: roomState(room, room.white.token),
        energy: balance.energy,
        isPremium: balance.isPremium,
      }, { status: 201 });
    }

    const room = await createRoom(client, null, username);
    await client.query("COMMIT");
    return Response.json({
      roomId: room.id,
      playerToken: room.white.token,
      color: "white",
      joinUrl: `/online?room=${encodeURIComponent(room.id)}`,
      state: roomState(room, room.white.token),
    }, { status: 201 });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Room create rollback failed:", rollbackError);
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
    console.error("Room create error:", error);
    return Response.json({ error: "Не удалось создать комнату." }, { status: 500 });
  } finally {
    client?.release();
  }
}
