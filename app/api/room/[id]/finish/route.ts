import { getSession } from "@/lib/auth";
import { awardGameAchievements } from "@/lib/achievements";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
import { writeAuditLog } from "@/lib/audit";
import { getRoom, roomPlayer, roomState } from "@/lib/rooms";
import type { PoolClient } from "pg";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const room = getRoom(id);
  if (!room) return Response.json({ error: "Комната не найдена." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Некорректный результат партии." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const token = typeof data.playerToken === "string" ? data.playerToken : "";
  const player = roomPlayer(room, token);
  if (!player) return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
  if (!room.black) return Response.json({ error: "Ожидается второй игрок." }, { status: 409 });
  const session = await getSession();
  if (room.finished) {
    const savedProfile = session ? room.profiles[session.userId] : undefined;
    return Response.json({
      success: true,
      state: roomState(room, token),
      profile: savedProfile && session ? { id: session.userId, ...savedProfile } : null,
    });
  }
  if (room.finishing) return Response.json({ error: "Завершение партии уже обрабатывается." }, { status: 409 });
  if (data.result !== "win" && data.result !== "loss" && data.result !== "draw") {
    return Response.json({ error: "Некорректный результат партии." }, { status: 400 });
  }

  const winner =
    data.result === "draw"
      ? "draw"
      : data.result === "win"
        ? player.color
        : player.color === "white"
          ? "black"
          : "white";
  if (room.winner && room.winner !== winner) {
    return Response.json({ error: "Заявленный результат не совпадает с завершением партии." }, { status: 409 });
  }
  if (winner !== "draw" && room.winner !== winner) {
    return Response.json({ error: "Партия ещё не завершена на сервере." }, { status: 409 });
  }
  if (winner === "draw" && room.winner !== "draw") {
    if (room.drawOfferedBy === null) {
      room.drawOfferedBy = player.color;
      room.version += 1;
      room.updatedAt = Date.now();
      return Response.json({
        success: false,
        drawOffered: true,
        state: roomState(room, token),
      });
    }
    if (room.drawOfferedBy === player.color) {
      return Response.json({ error: "Предложение ничьей должен принять второй игрок." }, { status: 409 });
    }
  }
  const firstUserId = room.white.userId;
  const secondUserId = room.black.userId;
  let client: PoolClient | undefined;
  room.finishing = true;
  try {
    let profile: { id: number; elo: number; league: string } | null = null;
    let profileUpdates: Record<number, { elo: number; league: string }> | null = null;
    if (firstUserId && secondUserId && firstUserId !== secondUserId) {
      client = await pool.connect();
      await client.query("BEGIN");
      const accounts = await client.query<{ id: number; elo: number; is_blocked: boolean }>(
        "SELECT id, elo, is_blocked FROM users WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE",
        [[firstUserId, secondUserId]],
      );
      const white = accounts.rows.find((row) => Number(row.id) === firstUserId);
      const black = accounts.rows.find((row) => Number(row.id) === secondUserId);
      if (accounts.rows.some((account) => account.is_blocked)) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Заблокированный аккаунт не может завершить рейтинговую партию." }, { status: 403 });
      }
      if (!white || !black) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Участник партии не найден." }, { status: 404 });
      }
      {
        const whiteElo = Number(white.elo);
        const blackElo = Number(black.elo);
        const score = winner === "draw" ? 0.5 : winner === "white" ? 1 : 0;
        const expected = 1 / (1 + 10 ** ((blackElo - whiteElo) / 400));
        let change = Math.round(32 * (score - expected));
        if (change === 0 && score !== 0.5) change = score > expected ? 1 : -1;
        const whiteNewElo = Math.max(100, whiteElo + change);
        const blackNewElo = Math.max(100, blackElo - change);
        const whiteResult = winner === "draw" ? "draw" : winner === "white" ? "win" : "loss";
        const blackResult = winner === "draw" ? "draw" : winner === "black" ? "win" : "loss";

        const savedGames = await client.query<{ id: number; userid: number }>(
          `INSERT INTO gamehistory (userid, result, fen, moves, game_mode, player_color, is_verified)
           VALUES ($1, $2, $3, $4, 'online', 'white', TRUE), ($5, $6, $3, $4, 'online', 'black', TRUE)
           RETURNING id, userid`,
          [
            firstUserId,
            whiteResult,
            room.fen,
            room.moves.map((move) => move.coordinate).join(", "),
            secondUserId,
            blackResult,
          ],
        );
        await client.query(
          `UPDATE users
           SET elo = CASE id WHEN $1 THEN $2 WHEN $3 THEN $4 END,
               league = CASE id WHEN $1 THEN $5 WHEN $3 THEN $6 END
           WHERE id IN ($1, $3)`,
          [
            firstUserId,
            whiteNewElo,
            secondUserId,
            blackNewElo,
            leagueForElo(whiteNewElo),
            leagueForElo(blackNewElo),
          ],
        );
        const whiteGame = savedGames.rows.find((row) => Number(row.userid) === firstUserId);
        const blackGame = savedGames.rows.find((row) => Number(row.userid) === secondUserId);
        if (!whiteGame || !blackGame) throw new Error("A finished room did not save both game records.");
        await client.query(
          `INSERT INTO rating_history (user_id, elo, game_id)
           VALUES ($1, $2, $3), ($4, $5, $6)`,
          [firstUserId, whiteNewElo, whiteGame.id, secondUserId, blackNewElo, blackGame.id],
        );
        await writeAuditLog(
          client,
          firstUserId,
          "game.finish.verified",
          "gamehistory",
          String(whiteGame.id),
          { result: whiteResult, roomId: room.id },
        );
        await writeAuditLog(
          client,
          secondUserId,
          "game.finish.verified",
          "gamehistory",
          String(blackGame.id),
          { result: blackResult, roomId: room.id },
        );
        await Promise.all([
          awardGameAchievements(client, firstUserId),
          awardGameAchievements(client, secondUserId),
        ]);
        profileUpdates = {
          [firstUserId]: { elo: whiteNewElo, league: leagueForElo(whiteNewElo) },
          [secondUserId]: { elo: blackNewElo, league: leagueForElo(blackNewElo) },
        };
      }
    } else if (firstUserId || secondUserId) {
      client = await pool.connect();
      await client.query("BEGIN");
      const userId = firstUserId ?? secondUserId;
      if (userId === null) throw new Error("A room without an account reached game persistence.");
      const color = firstUserId ? "white" : "black";
      const result = winner === "draw" ? "draw" : winner === color ? "win" : "loss";
      const account = await client.query<{ is_blocked: boolean }>(
        "SELECT is_blocked FROM users WHERE id = $1 FOR UPDATE",
        [userId],
      );
      if (!account.rows[0] || account.rows[0].is_blocked) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Аккаунт участника недоступен." }, { status: account.rows[0] ? 403 : 404 });
      }
      const savedGame = await client.query<{ id: number }>(
        `INSERT INTO gamehistory (userid, result, fen, moves, game_mode, player_color, is_verified)
         VALUES ($1, $2, $3, $4, 'online', $5, TRUE)
         RETURNING id`,
        [userId, result, room.fen, room.moves.map((move) => move.coordinate).join(", "), color],
      );
      await writeAuditLog(
        client,
        userId,
        "game.finish.verified",
        "gamehistory",
        String(savedGame.rows[0].id),
        { result, roomId: room.id, rated: false },
      );
      await awardGameAchievements(client, userId);
    }
    if (client) await client.query("COMMIT");
    if (profileUpdates) {
      Object.assign(room.profiles, profileUpdates);
      const accountProfile = session ? room.profiles[session.userId] : undefined;
      if (accountProfile && session) profile = { id: session.userId, ...accountProfile };
    }

    room.finished = true;
    room.finishing = false;
    room.winner = winner;
    room.version += 1;
    room.updatedAt = Date.now();
    return Response.json({ success: true, state: roomState(room, token), profile });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Room finish rollback failed:", rollbackError);
      }
    }
    console.error("Room finish error:", error);
    return Response.json({ error: "Не удалось завершить партию." }, { status: 500 });
  } finally {
    room.finishing = false;
    client?.release();
  }
}
