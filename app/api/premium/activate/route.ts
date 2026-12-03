import { getSession } from "@/lib/auth";
import { awardPremiumAchievement } from "@/lib/achievements";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
import { regenerateEnergy } from "@/lib/energy";
import type { PoolClient } from "pg";

export async function POST() {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Войдите, чтобы активировать Premium." }, { status: 401 });
  }

  let client: PoolClient | undefined;
  try {
    await regenerateEnergy(session.userId);
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE users SET is_premium = TRUE
       WHERE id = $1
       RETURNING id, username, elo, energy, role, is_premium`,
      [session.userId],
    );
    const account = result.rows[0] as
      | {
          id: number;
          username: string;
          elo: number;
          energy: number;
          role: string;
          is_premium: boolean;
        }
      | undefined;

    if (!account) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Профиль не найден." }, { status: 404 });
    }

    await awardPremiumAchievement(client, session.userId);
    await client.query("COMMIT");
    return Response.json({ ...account, league: leagueForElo(account.elo) });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Premium activation rollback failed:", rollbackError);
      }
    }
    console.error("Premium activation failed:", error);
    return Response.json({ error: "Не удалось активировать Premium." }, { status: 500 });
  } finally {
    client?.release();
  }
}
