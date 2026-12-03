import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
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
    return Response.json({ error: "Некорректные данные пользователя или Elo." }, { status: 400 });
  }
  const { id, elo } = body as Record<string, unknown>;
  if (!Number.isSafeInteger(Number(id)) || Number(id) < 1 ||
      !Number.isInteger(elo) || Number(elo) < 100 || Number(elo) > 3000) {
    return Response.json({ error: "Введите Elo от 100 до 3000." }, { status: 400 });
  }
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      "UPDATE users SET elo = $1, league = $2 WHERE id = $3 RETURNING id, username, elo, league",
      [elo, leagueForElo(Number(elo)), Number(id)],
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    await writeAuditLog(client, admin.userId, "user.elo.update", "user", String(id), { elo });
    await client.query("COMMIT");
    return Response.json({ success: true, user: result.rows[0] });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Admin Elo update rollback failed:", rollbackError);
      }
    }
    console.error("Admin Elo update error:", error);
    return Response.json({ error: "Не удалось изменить Elo." }, { status: 500 });
  } finally {
    client?.release();
  }
}
