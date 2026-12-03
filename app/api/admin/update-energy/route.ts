import { requirePuzzleModerator } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { pool } from "@/lib/db";
import type { PoolClient } from "pg";

export async function POST(request: Request) {
  const moderator = await requirePuzzleModerator();
  if (moderator instanceof Response) return moderator;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Некорректные данные энергии." }, { status: 400 });
  }

  const { id, energy, refill } = body as Record<string, unknown>;
  const userId = Number(id);
  if (
    !Number.isSafeInteger(userId) ||
    userId < 1 ||
    (refill !== true && (
      typeof energy !== "number" ||
      !Number.isInteger(energy) ||
      energy < 0 ||
      energy > 999
    )) ||
    (refill !== undefined && typeof refill !== "boolean")
  ) {
    return Response.json({ error: "Энергия должна быть целым числом от 0 до 999." }, { status: 400 });
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query<{
      id: number;
      username: string;
      energy: number;
      is_premium: boolean;
    }>(
      refill === true
      ? `UPDATE users SET energy = LEAST(999, energy + 5), last_energy_update = NOW()
           WHERE id = $1 RETURNING id, username, energy, is_premium`
      : `UPDATE users SET energy = $1, last_energy_update = NOW()
           WHERE id = $2 RETURNING id, username, energy, is_premium`,
      refill === true ? [userId] : [energy, userId],
    );
    const user = result.rows[0];
    if (!user) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    await writeAuditLog(
      client,
      moderator.userId,
      refill === true ? "user.energy.refill" : "user.energy.set",
      "user",
      String(user.id),
      refill === true ? { amount: 5, energy: user.energy } : { energy: user.energy },
    );
    await client.query("COMMIT");
    return Response.json({ success: true, user });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Admin energy update rollback failed:", rollbackError);
      }
    }
    console.error("Admin energy update failed:", error);
    return Response.json({ error: "Не удалось изменить энергию." }, { status: 500 });
  } finally {
    client?.release();
  }
}
