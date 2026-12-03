import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { awardPremiumAchievement } from "@/lib/achievements";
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
    return Response.json({ error: "Некорректный статус Premium." }, { status: 400 });
  }
  const { id, premiumStatus } = body as Record<string, unknown>;
  const userId = Number(id);
  if (!Number.isSafeInteger(userId) || userId < 1 || typeof premiumStatus !== "boolean") {
    return Response.json({ error: "Некорректный статус Premium." }, { status: 400 });
  }
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      "UPDATE users SET is_premium = $1 WHERE id = $2 RETURNING id",
      [premiumStatus, userId],
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    if (premiumStatus) await awardPremiumAchievement(client, userId);
    await writeAuditLog(client, admin.userId, "user.premium.update", "user", String(userId), { isPremium: premiumStatus });
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Admin premium update rollback failed:", rollbackError);
      }
    }
    console.error("Admin premium update error:", error);
    return Response.json({ error: "Не удалось изменить статус Premium." }, { status: 500 });
  } finally {
    client?.release();
  }
}
