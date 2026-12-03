import { createHash } from "node:crypto";
import { awardGameAchievements } from "@/lib/achievements";
import { getSession } from "@/lib/auth";
import { ensureDailyMatchesTable } from "@/lib/daily-match";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
import type { PoolClient, QueryResultRow } from "pg";

function botEloForDifficulty(level: number): number | null {
  if (!Number.isInteger(level) || level < 1 || level > 20) return null;
  if (level <= 2) return 800;
  if (level <= 5) return 1200;
  if (level <= 10) return 1600;
  return 2000;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Войдите, чтобы сохранить партию." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Некорректные данные партии." }, { status: 400 });
  }

  const data = body as Record<string, unknown>;
  const result = data.result;
  const fen = data.fen;
  const moves = data.moves;
  const gameMode = data.gameMode === "pvp" ? "pvp" : data.gameMode === "pvc" ? "pvc" : null;
  const difficulty = typeof data.difficulty === "number" ? data.difficulty : Number.NaN;
  const playerColor = data.playerColor === undefined ? "white" : data.playerColor;
  const dailyMatch = data.dailyMatch === true;
  const botElo = gameMode === "pvc" ? botEloForDifficulty(difficulty) : null;

  if (
    (result !== "win" && result !== "loss" && result !== "draw") ||
    typeof fen !== "string" ||
    fen.length > 256 ||
    typeof moves !== "string" ||
    moves.length > 20_000 ||
    gameMode === null ||
    (playerColor !== "white" && playerColor !== "black") ||
    (gameMode === "pvc" && botElo === null) ||
    (data.dailyMatch !== undefined && typeof data.dailyMatch !== "boolean") ||
    (data.saveKey !== undefined && (
      typeof data.saveKey !== "string" ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(data.saveKey)
    )) ||
    (dailyMatch && (gameMode !== "pvc" || difficulty !== 5))
  ) {
    return Response.json({ error: "Проверьте результат партии и уровень соперника." }, { status: 400 });
  }

  const saveKey = typeof data.saveKey === "string"
    ? data.saveKey
    : createHash("sha256")
      .update(JSON.stringify([result, fen, moves, gameMode, playerColor, gameMode === "pvc" ? difficulty : null, dailyMatch]))
      .digest("hex");

  let client: PoolClient | undefined;
  try {
    if (dailyMatch) await ensureDailyMatchesTable();
    client = await pool.connect();
    await client.query("BEGIN");
    const accountResult = await client.query<QueryResultRow>(
      "SELECT elo FROM users WHERE id = $1 FOR UPDATE",
      [session.userId],
    );
    if (accountResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    if (dailyMatch) {
      const previousMatch = await client.query(
        `SELECT 1 FROM daily_matches
         WHERE user_id = $1 AND match_date = (NOW() AT TIME ZONE 'UTC')::date`,
        [session.userId],
      );
      if (previousMatch.rows.length) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Дневной матч уже сыгран сегодня." }, { status: 409 });
      }
    }

    const oldElo = Number(accountResult.rows[0].elo);
    if (!Number.isFinite(oldElo)) throw new Error("Stored player Elo is not numeric.");
    const actualScore = result === "win" ? 1 : result === "draw" ? 0.5 : 0;
    const opponentElo = botElo ?? oldElo;
    const expectedScore = 1 / (1 + 10 ** ((opponentElo - oldElo) / 400));
    let eloChange = Math.round(32 * (actualScore - expectedScore));
    if (eloChange === 0 && result !== "draw" && actualScore !== expectedScore) {
      eloChange = actualScore > expectedScore ? 1 : -1;
    }
    const newElo = Math.max(100, Math.round(oldElo + eloChange));
    eloChange = newElo - oldElo;
    const league = leagueForElo(newElo);

    const savedGame = await client.query(
      `INSERT INTO gamehistory
         (userid, result, fen, moves, game_mode, player_color, opponent_level, save_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (userid, save_key) WHERE save_key IS NOT NULL DO NOTHING
       RETURNING id`,
      [session.userId, result, fen, moves, gameMode, playerColor, gameMode === "pvc" ? difficulty : null, saveKey],
    );
    if (!savedGame.rows.length) {
      const duplicate = await client.query(
        "SELECT id FROM gamehistory WHERE userid = $1 AND save_key = $2",
        [session.userId, saveKey],
      );
      await client.query("ROLLBACK");
      return Response.json({
        success: true,
        duplicate: true,
        gameId: duplicate.rows[0]?.id,
        elo: oldElo,
        eloChange: 0,
        league: leagueForElo(oldElo),
      });
    }
    await client.query("UPDATE users SET elo = $1, league = $2 WHERE id = $3", [
      newElo,
      league,
      session.userId,
    ]);
    await client.query(
      "INSERT INTO rating_history (user_id, elo, game_id) VALUES ($1, $2, $3)",
      [session.userId, newElo, savedGame.rows[0].id],
    );
    await awardGameAchievements(client, session.userId);
    if (dailyMatch) {
      await client.query(
        `INSERT INTO daily_matches (user_id, match_date, result, elo, elo_change, league)
         VALUES ($1, (NOW() AT TIME ZONE 'UTC')::date, $2, $3, $4, $5)`,
        [session.userId, result, newElo, eloChange, league],
      );
    }
    await client.query("COMMIT");

    return Response.json({
      success: true,
      gameId: savedGame.rows[0].id,
      elo: newElo,
      eloChange,
      league,
      ...(dailyMatch
        ? {
            dailyMatch: {
              date: new Date().toISOString().slice(0, 10),
              result,
              elo: newElo,
              eloChange,
              league,
            },
          }
        : {}),
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Game save rollback failed:", rollbackError);
      }
    }
    console.error("Game save error:", error);
    return Response.json({ error: "Не удалось сохранить партию." }, { status: 500 });
  } finally {
    client?.release();
  }
}
