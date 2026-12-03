import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { pool } from "@/lib/db";
import type { PieceColor } from "@/lib/chess/types";

type QueryExecutor = Pool | PoolClient;
type RoomStatus = "waiting" | "active" | "finished";

export type RoomPlayer = {
  color: PieceColor;
  token: string;
  userId: number | null;
  username: string;
  lastSeenAt: number;
};

export type RoomMove = { coordinate: string; uci: string };

export type Room = {
  id: string;
  white: RoomPlayer;
  black: RoomPlayer | null;
  moves: RoomMove[];
  turn: PieceColor;
  fen: string;
  version: number;
  status: RoomStatus;
  winner: PieceColor | "draw" | null;
  drawOfferedBy: PieceColor | null;
  updatedAt: number;
};

type RoomRow = {
  code: string;
  status: RoomStatus;
  fen: string;
  turn: PieceColor;
  moves_json: RoomMove[];
  white_user_id: number | null;
  black_user_id: number | null;
  white_token: string;
  black_token: string | null;
  winner: PieceColor | "draw" | null;
  version: number;
  white_username: string;
  black_username: string | null;
  white_last_seen_at: Date | string;
  black_last_seen_at: Date | string | null;
  draw_offered_by: PieceColor | null;
  updated_at: Date | string;
};

export const INITIAL_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function milliseconds(value: Date | string | null): number {
  return value === null ? 0 : new Date(value).getTime();
}

function mapRoom(row: RoomRow): Room {
  return {
    id: row.code,
    white: {
      color: "white",
      token: row.white_token,
      userId: row.white_user_id === null ? null : Number(row.white_user_id),
      username: row.white_username,
      lastSeenAt: milliseconds(row.white_last_seen_at),
    },
    black: row.black_token
      ? {
          color: "black",
          token: row.black_token,
          userId: row.black_user_id === null ? null : Number(row.black_user_id),
          username: row.black_username ?? "Гость",
          lastSeenAt: milliseconds(row.black_last_seen_at),
        }
      : null,
    moves: Array.isArray(row.moves_json) ? row.moves_json : [],
    turn: row.turn,
    fen: row.fen,
    version: Number(row.version),
    status: row.status,
    winner: row.winner,
    drawOfferedBy: row.draw_offered_by,
    updatedAt: milliseconds(row.updated_at),
  };
}

const ROOM_COLUMNS = `code, status, fen, turn, moves_json,
  white_user_id, black_user_id, white_token, black_token, winner, version,
  white_username, black_username, white_last_seen_at, black_last_seen_at,
  draw_offered_by, updated_at`;

export async function getRoom(id: string, executor: QueryExecutor = pool): Promise<Room | null> {
  const result = await executor.query<RoomRow>(
    `SELECT ${ROOM_COLUMNS} FROM online_rooms WHERE code = $1`,
    [id],
  );
  return result.rows[0] ? mapRoom(result.rows[0]) : null;
}

export async function getRoomForUpdate(
  executor: PoolClient,
  id: string,
): Promise<Room | null> {
  const result = await executor.query<RoomRow>(
    `SELECT ${ROOM_COLUMNS} FROM online_rooms WHERE code = $1 FOR UPDATE`,
    [id],
  );
  return result.rows[0] ? mapRoom(result.rows[0]) : null;
}

export async function createRoom(
  executor: QueryExecutor,
  userId: number | null,
  username: string,
): Promise<Room> {
  const code = randomBytes(6).toString("hex");
  const token = randomBytes(24).toString("hex");
  await executor.query(
    `INSERT INTO online_rooms
       (code, status, fen, turn, white_user_id, white_token, white_username)
     VALUES ($1, 'waiting', $2, 'white', $3, $4, $5)`,
    [code, INITIAL_FEN, userId, token, username.trim().slice(0, 32) || "Гость"],
  );
  const room = await getRoom(code, executor);
  if (!room) throw new Error("ROOM_CREATE_FAILED");
  return room;
}

export async function joinRoom(
  executor: PoolClient,
  room: Room,
  userId: number | null,
  username: string,
): Promise<{ room: Room; player: RoomPlayer }> {
  if (room.status === "finished") throw new Error("ROOM_FINISHED");
  if (room.black) throw new Error("ROOM_FULL");
  const playerToken = randomBytes(24).toString("hex");
  const result = await executor.query<RoomRow>(
    `UPDATE online_rooms
     SET black_user_id = $1,
         black_token = $2,
         black_username = $3,
         black_last_seen_at = NOW(),
         status = 'active',
         version = version + 1,
         updated_at = NOW()
     WHERE code = $4 AND status = 'waiting' AND black_token IS NULL
     RETURNING ${ROOM_COLUMNS}`,
    [userId, playerToken, username.trim().slice(0, 32) || "Гость", room.id],
  );
  if (!result.rows[0]) throw new Error("ROOM_FULL");
  const updatedRoom = mapRoom(result.rows[0]);
  const player = updatedRoom.black;
  if (!player) throw new Error("ROOM_JOIN_FAILED");
  return { room: updatedRoom, player };
}

export function roomPlayer(room: Room, token: string): RoomPlayer | null {
  if (room.white.token === token) return room.white;
  if (room.black?.token === token) return room.black;
  return null;
}

export async function touchRoom(
  executor: QueryExecutor,
  room: Room,
  player: RoomPlayer,
): Promise<void> {
  await executor.query(
    player.color === "white"
      ? "UPDATE online_rooms SET white_last_seen_at = NOW() WHERE code = $1"
      : "UPDATE online_rooms SET black_last_seen_at = NOW() WHERE code = $1",
    [room.id],
  );
  player.lastSeenAt = Date.now();
}

export async function saveRoom(
  executor: QueryExecutor,
  room: Room,
  expectedVersion: number,
): Promise<boolean> {
  const nextStatus: RoomStatus = room.status === "finished"
    ? "finished"
    : room.black
      ? "active"
      : "waiting";
  const result = await executor.query(
    `UPDATE online_rooms
     SET status = $1,
         fen = $2,
         turn = $3,
         moves_json = $4::jsonb,
         winner = $5,
         draw_offered_by = $6,
         version = $7,
         updated_at = NOW()
     WHERE code = $8 AND version = $9`,
    [
      nextStatus,
      room.fen,
      room.turn,
      JSON.stringify(room.moves),
      room.winner,
      room.drawOfferedBy,
      room.version,
      room.id,
      expectedVersion,
    ],
  );
  return result.rowCount === 1;
}

export function roomState(room: Room, token: string) {
  const now = Date.now();
  const status = (player: RoomPlayer | null) =>
    player
      ? {
          username: player.username,
          connected: now - player.lastSeenAt < 15_000,
        }
      : null;
  const player = roomPlayer(room, token);
  return {
    roomId: room.id,
    color: player?.color ?? null,
    started: Boolean(room.black),
    finished: room.status === "finished",
    winner: room.winner,
    drawOfferedBy: room.drawOfferedBy,
    version: room.version,
    turn: room.turn,
    fen: room.fen,
    moves: room.moves.map((move) => move.coordinate),
    lastMoveUci: room.moves.length ? room.moves[room.moves.length - 1].uci : null,
    players: { white: status(room.white), black: status(room.black) },
  };
}
