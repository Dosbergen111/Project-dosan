import { stateFromFen, stateToFen } from "@/lib/chess/board";
import { moveToUci } from "@/lib/chess/moves";
import { gameOutcome, getLegalMoves, makeMove } from "@/lib/chess/rules";
import { getRoom, roomPlayer, roomState, saveRoom } from "@/lib/rooms";
import { pool } from "@/lib/db";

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
    return Response.json({ error: "Некорректный ход." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const playerToken = typeof data.playerToken === "string" ? data.playerToken : "";
  if (!/^[a-f0-9]{48}$/i.test(playerToken)) {
    return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
  }

  try {
    const room = await getRoom(id);
    if (!room) return Response.json({ error: "Комната не найдена." }, { status: 404 });
    const player = roomPlayer(room, playerToken);
    if (!player) return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
    if (!room.black || room.status === "finished") {
      return Response.json({ error: "Комната не принимает ходы." }, { status: 409 });
    }
    if (room.winner) {
      return Response.json({ error: "Партия уже завершена." }, { status: 409 });
    }
    if (!Number.isSafeInteger(data.expectedVersion) || data.expectedVersion !== room.version) {
      return Response.json({ error: "Состояние комнаты изменилось. Обновите позицию." }, { status: 409 });
    }
    if (player.color !== room.turn) {
      return Response.json({ error: "Сейчас ход соперника." }, { status: 409 });
    }
    if (typeof data.move !== "string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(data.move)) {
      return Response.json({ error: "Некорректный ход." }, { status: 400 });
    }

    const current = stateFromFen(room.fen);
    if (!current) return Response.json({ error: "Позиция в комнате повреждена." }, { status: 500 });
    const requested = data.move.toLowerCase();
    const legal = getLegalMoves(current).find((move) => moveToUci(move) === requested);
    if (!legal) return Response.json({ error: "Недопустимый ход." }, { status: 400 });
    const next = makeMove(current, legal);
    if (!next) return Response.json({ error: "Недопустимый ход." }, { status: 400 });

    const expectedVersion = room.version;
    room.moves.push({
      coordinate: `${requested.slice(0, 2)}-${requested.slice(2, 4)}`,
      uci: requested,
    });
    room.fen = stateToFen(next);
    room.turn = next.turn;
    const outcome = gameOutcome(next);
    if (outcome) room.winner = outcome === "checkmate" ? player.color : "draw";
    room.version += 1;
    room.updatedAt = Date.now();

    if (!(await saveRoom(pool, room, expectedVersion))) {
      return Response.json({ error: "Состояние комнаты изменилось. Обновите позицию." }, { status: 409 });
    }
    return Response.json({ state: roomState(room, player.token) });
  } catch (error) {
    console.error("Room move failed:", error);
    return Response.json({ error: "Не удалось отправить ход." }, { status: 500 });
  }
}
