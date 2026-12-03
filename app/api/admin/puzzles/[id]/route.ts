import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";
import { isJsonError, readJsonBody, validPuzzleId, writePuzzleAudit } from "@/lib/puzzle-admin";
import { validatePuzzleInput } from "@/lib/puzzles";
import type { PoolClient } from "pg";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const { id } = await context.params;
  if (!validPuzzleId(id)) return Response.json({ error: "Некорректный ID задачи." }, { status: 400 });
  try {
    const result = await pool.query(
      `SELECT id, fen, moves, rating, themes, source, is_active, created_at
       FROM puzzles WHERE id = $1`,
      [id],
    );
    if (!result.rows[0]) return Response.json({ error: "Задача не найдена." }, { status: 404 });
    await pool.query(
      `INSERT INTO audit_log (actor_id, action, entity, entity_id)
       VALUES ($1, 'puzzle.view', 'puzzle', $2)`,
      [staff.userId, id],
    );
    return Response.json({ puzzle: result.rows[0] });
  } catch (error) {
    console.error("Admin puzzle lookup failed:", error);
    return Response.json({ error: "Не удалось загрузить задачу." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const { id } = await context.params;
  if (!validPuzzleId(id)) return Response.json({ error: "Некорректный ID задачи." }, { status: 400 });
  const body = await readJsonBody(request);
  if (isJsonError(body)) return body;
  const validation = validatePuzzleInput(body);
  if (!validation.data) return Response.json({ error: validation.error }, { status: 400 });
  const { fen, moves, rating, themes, isActive } = validation.data;
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE puzzles SET fen = $1, moves = $2, rating = $3, themes = $4::text[],
         is_active = $5
       WHERE id = $6 RETURNING id`,
      [fen, moves, rating, themes, isActive, id],
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Задача не найдена." }, { status: 404 });
    }
    await writePuzzleAudit(client, staff.userId, "puzzle.update", "puzzle", id, {
      fields: ["fen", "moves", "rating", "themes", "is_active"],
    });
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle update rollback failed:", rollbackError);
      }
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ error: "Задача с таким сочетанием FEN и решения уже существует." }, { status: 409 });
    }
    console.error("Admin puzzle update failed:", error);
    return Response.json({ error: "Не удалось изменить задачу." }, { status: 500 });
  } finally {
    client?.release();
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const { id } = await context.params;
  if (!validPuzzleId(id)) return Response.json({ error: "Некорректный ID задачи." }, { status: 400 });
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      "UPDATE puzzles SET is_active = FALSE WHERE id = $1 RETURNING id",
      [id],
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Задача не найдена." }, { status: 404 });
    }
    await writePuzzleAudit(client, staff.userId, "puzzle.deactivate", "puzzle", id, { isActive: false });
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle deactivation rollback failed:", rollbackError);
      }
    }
    console.error("Admin puzzle deactivation failed:", error);
    return Response.json({ error: "Не удалось деактивировать задачу." }, { status: 500 });
  } finally {
    client?.release();
  }
}
