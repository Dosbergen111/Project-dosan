import { getSession } from "@/lib/auth";
import { awardGameAchievements } from "@/lib/achievements";
import { pool } from "@/lib/db";
import { leagueForElo } from "@/lib/elo";
import { writeAuditLog } from "@/lib/audit";
import {
  getRoomForUpdate,
  roomPlayer,
  roomState,
  saveRoom,
} from "@/lib/rooms";
import type { PoolClient } from "pg";

type GameResult = "win" | "loss" | "draw";
type RoomWinner = "white" | "black" | "draw";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[a-f0-9]{12}$/i.test(id)) {
    return Response.json({ error: "Некорректный код комнаты." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Некорректный результат партии." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const token = typeof data.playerToken === "string" ? data.playerToken : "";
  const result = data.result;
  if (!/^[a-f0-9]{48}$/i.test(token)) {
    return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
  }
  if (result !== "win" && result !== "loss" && result !== "draw") {
    return Response.json({ error: "Некорректный результат партии." }, { status: 400 });
  }

  const session = await getSession();
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await getRoomForUpdate(client, id);
    if (!room) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Комната не найдена." }, { status: 404 });
    }
    const player = roomPlayer(room, token);
    if (!player) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
    }
    if (!room.black) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Ожидается второй игрок." }, { status: 409 });
    }
    if (room.status === "finished") {
      const profile = session && [room.white.userId, room.black.userId].includes(session.userId)
        ? await client.query<{ id: number; elo: number; league: string }>(
            "SELECT id, elo, league FROM users WHERE id = $1",
            [session.userId],
          )
        : null;
      await client.query("COMMIT");
      return Response.json({
        success: true,
        state: roomState(room, token),
        profile: profile?.rows[0] ?? null,
      });
    }
    const winner: RoomWinner = result === "draw"
      ? "draw"
      : result === "win"
        ? player.color
        : player.color === "white" ? "black" : "white";

    if (room.winner && room.winner !== winner) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Заявленный результат не совпадает с завершением партии." }, { status: 409 });
    }
    if (winner !== "draw" && room.winner !== winner) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Партия ещё не завершена на сервере." }, { status: 409 });
    }
    if (winner === "draw" && room.winner !== "draw") {
      if (room.drawOfferedBy === null) {
        const expectedVersion = room.version;
        room.drawOfferedBy = player.color;
        room.version += 1;
        if (!(await saveRoom(client, room, expectedVersion))) {
          await client.query("ROLLBACK");
          return Response.json({ error: "Состояние комнаты изменилось. Повторите попытку." }, { status: 409 });
        }
        await client.query("COMMIT");
        return Response.json({
          success: false,
          drawOffered: true,
          state: roomState(room, token),
        });
      }
      if (room.drawOfferedBy === player.color) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Предложение ничьей должен принять второй игрок." }, { status: 409 });
      }
    }

    const expectedVersion = room.version;
    const whiteUserId = room.white.userId;
    const blackUserId = room.black.userId;
    let profile: { id: number; elo: number; league: string } | null = null;
    if (whiteUserId && blackUserId && whiteUserId !== blackUserId) {
      const accounts = await client.query<{
        id: number;
        elo: number;
        is_blocked: boolean;
      }>(
        "SELECT id, elo, is_blocked FROM users WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE",
        [[whiteUserId, blackUserId]],
      );
      const white = accounts.rows.find((account) => Number(account.id) === whiteUserId);
      const black = accounts.rows.find((account) => Number(account.id) === blackUserId);
      if (accounts.rows.some((account) => account.is_blocked)) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Заблокированный аккаунт не может завершить рейтинговую партию." }, { status: 403 });
      }
      if (!white || !black) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Участник партии не найден." }, { status: 404 });
      }

      const whiteElo = Number(white.elo);
      const blackElo = Number(black.elo);
      const score = winner === "draw" ? 0.5 : winner === "white" ? 1 : 0;
      const expected = 1 / (1 + 10 ** ((blackElo - whiteElo) / 400));
      let change = Math.round(32 * (score - expected));
      if (change === 0 && score !== 0.5) change = score > expected ? 1 : -1;
      const whiteNewElo = Math.max(100, whiteElo + change);
      const blackNewElo = Math.max(100, blackElo - change);
      const whiteLeague = leagueForElo(whiteNewElo);
      const blackLeague = leagueForElo(blackNewElo);
      const whiteResult: GameResult = winner === "draw" ? "draw" : winner === "white" ? "win" : "loss";
      const blackResult: GameResult = winner === "draw" ? "draw" : winner === "black" ? "win" : "loss";
      const savedGames = await client.query<{ id: number; userid: number }>(
        `INSERT INTO gamehistory (userid, result, fen, moves, game_mode, player_color, is_verified)
         VALUES ($1, $2, $3, $4, 'online', 'white', TRUE), ($5, $6, $3, $4, 'online', 'black', TRUE)
         RETURNING id, userid`,
        [
          whiteUserId,
          whiteResult,
          room.fen,
          room.moves.map((move) => move.coordinate).join(", "),
          blackUserId,
          blackResult,
        ],
      );
      await client.query(
        `UPDATE users
         SET elo = CASE id WHEN $1 THEN $2 WHEN $3 THEN $4 END,
             league = CASE id WHEN $1 THEN $5 WHEN $3 THEN $6 END
         WHERE id IN ($1, $3)`,
        [whiteUserId, whiteNewElo, blackUserId, blackNewElo, whiteLeague, blackLeague],
      );
      const whiteGame = savedGames.rows.find((game) => Number(game.userid) === whiteUserId);
      const blackGame = savedGames.rows.find((game) => Number(game.userid) === blackUserId);
      if (!whiteGame || !blackGame) throw new Error("Finished room did not save both game records.");
      await client.query(
        `INSERT INTO rating_history (user_id, elo, game_id)
         VALUES ($1, $2, $3), ($4, $5, $6)`,
        [whiteUserId, whiteNewElo, whiteGame.id, blackUserId, blackNewElo, blackGame.id],
      );
      await writeAuditLog(
        client,
        whiteUserId,
        "game.finish.verified",
        "gamehistory",
        String(whiteGame.id),
        { result: whiteResult, roomId: room.id },
      );
      await writeAuditLog(
        client,
        blackUserId,
        "game.finish.verified",
        "gamehistory",
        String(blackGame.id),
        { result: blackResult, roomId: room.id },
      );
      await Promise.all([
        awardGameAchievements(client, whiteUserId),
        awardGameAchievements(client, blackUserId),
      ]);
      if (session?.userId === whiteUserId) {
        profile = { id: whiteUserId, elo: whiteNewElo, league: whiteLeague };
      } else if (session?.userId === blackUserId) {
        profile = { id: blackUserId, elo: blackNewElo, league: blackLeague };
      }
    } else if (whiteUserId || blackUserId) {
      const userId = whiteUserId ?? blackUserId;
      if (userId === null) throw new Error("A room without an account reached game persistence.");
      const color = whiteUserId ? "white" : "black";
      const singleResult: GameResult = winner === "draw" ? "draw" : winner === color ? "win" : "loss";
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
        [userId, singleResult, room.fen, room.moves.map((move) => move.coordinate).join(", "), color],
      );
      await writeAuditLog(
        client,
        userId,
        "game.finish.verified",
        "gamehistory",
        String(savedGame.rows[0].id),
        { result: singleResult, roomId: room.id, rated: false },
      );
      await awardGameAchievements(client, userId);
    }

    room.status = "finished";
    room.winner = winner;
    room.version += 1;
    room.updatedAt = Date.now();
    if (!(await saveRoom(client, room, expectedVersion))) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Состояние комнаты изменилось. Повторите попытку." }, { status: 409 });
    }
    await client.query("COMMIT");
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
    client?.release();
  }
}