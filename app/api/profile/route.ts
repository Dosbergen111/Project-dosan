import { getSession, SessionConfigurationError } from "@/lib/auth";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
import { regenerateEnergy } from "@/lib/energy";

export async function GET() {
  let session;
  try {
    session = await getSession();
  } catch (error) {
    if (error instanceof SessionConfigurationError) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    throw error;
  }
  if (!session) return Response.json({ error: "Войдите, чтобы открыть профиль." }, { status: 401 });
  const userId = session.userId;

  try {
    await regenerateEnergy(userId);
    const [profileResult, statsResult, gamesResult] = await Promise.all([
      pool.query(
      `SELECT id, username, elo, energy, role, is_premium, is_blocked, last_energy_update,
              display_name, country, about, created_at AS "createdAt",
              avatar_status AS "avatarStatus", avatar_updated_at AS "avatarUpdatedAt",
              (SELECT COUNT(*) + 1 FROM users AS ranked
               WHERE ranked.elo > profile.elo) AS rank
       FROM users AS profile
       WHERE id = $1`,
        [userId],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS played,
                COUNT(*) FILTER (WHERE result = 'win')::int AS wins,
                COUNT(*) FILTER (WHERE result = 'draw')::int AS draws,
                COUNT(*) FILTER (WHERE result = 'loss')::int AS losses,
                COALESCE(
                  ROUND(100.0 * COUNT(*) FILTER (WHERE result = 'win') / NULLIF(COUNT(*), 0), 1),
                  0
                )::float AS "winRatePct",
                COUNT(*) FILTER (WHERE game_mode = 'pvc')::int AS "pvcPlayed",
                COUNT(*) FILTER (WHERE game_mode = 'daily')::int AS "dailyPlayed",
                COUNT(*) FILTER (WHERE game_mode = 'online')::int AS "onlinePlayed"
         FROM gamehistory WHERE userid = $1`,
        [userId],
      ),
      pool.query(
        `SELECT id, result, is_verified AS "isVerified", moves, created_at AS "createdAt",
                game_mode AS "gameMode", player_color AS "playerColor",
                opponent_level AS "opponentLevel"
         FROM gamehistory WHERE userid = $1
         ORDER BY created_at DESC, id DESC LIMIT 10`,
        [userId],
      ),
    ]);
    const user = profileResult.rows[0] as
      | {
          id: number;
          username: string;
          elo: number;
          energy: number;
          role: string;
          is_premium: boolean;
          is_blocked: boolean;
          last_energy_update: Date;
          rank: string;
          display_name: string | null;
          country: string | null;
          about: string | null;
          createdAt: Date | null;
          avatarStatus: "none" | "pending" | "approved" | "rejected";
          avatarUpdatedAt: Date | null;
        }
      | undefined;

    if (!user) {
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    if (user.is_blocked) {
      return Response.json({ error: "Этот аккаунт заблокирован." }, { status: 403 });
    }

    return Response.json({
      ...user,
      league: leagueForElo(user.elo),
      stats: {
        ...statsResult.rows[0],
        modes: {
          pvc: statsResult.rows[0]?.pvcPlayed ?? 0,
          daily: statsResult.rows[0]?.dailyPlayed ?? 0,
          online: statsResult.rows[0]?.onlinePlayed ?? 0,
        },
      },
      games: gamesResult.rows,
    });
  } catch (error) {
    console.error("Profile error:", error);
    return Response.json({ error: "Профиль временно недоступен." }, { status: 500 });
  }
}
