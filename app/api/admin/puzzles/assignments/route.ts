import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";
import { isJsonError, readJsonBody, validPuzzleId, writePuzzleAudit } from "@/lib/puzzle-admin";
import type { PoolClient } from "pg";

const PAGE_SIZE = 20;

export async function GET(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const params = new URL(request.url).searchParams;
  const page = Number(params.get("page") ?? 1);
  const userIdValue = params.get("user_id");
  const userId = userIdValue === null ? null : Number(userIdValue);
  if (
    !Number.isSafeInteger(page) || page < 1 ||
    (userId !== null && (!Number.isSafeInteger(userId) || userId < 1))
  ) return Response.json({ error: "Проверьте параметры списка назначений." }, { status: 400 });

  const conditions: string[] = [];
  const values: number[] = [];
  if (userId !== null) {
    values.push(userId);
    conditions.push(`a.user_id = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const countValues = [...values];
  values.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  try {
    const [assignments, count] = await Promise.all([
      pool.query(
        `SELECT a.id, a.puzzle_id, a.user_id, u.username, a.assigned_by,
           a.note, a.due_at, a.status, a.created_at
         FROM puzzle_assignments a JOIN users u ON u.id = a.user_id
         ${where} ORDER BY a.created_at DESC
         LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM puzzle_assignments a ${where}`, countValues),
    ]);
    const total = Number(count.rows[0]?.total ?? 0);
    await pool.query(
      `INSERT INTO audit_log (actor_id, action, entity, details)
       VALUES ($1, 'puzzle.assignment.list', 'puzzle_assignment', $2::jsonb)`,
      [staff.userId, JSON.stringify({ page, total, userId })],
    );
    return Response.json({ assignments: assignments.rows, page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE) });
  } catch (error) {
    console.error("Admin puzzle assignments list failed:", error);
    return Response.json({ error: "Не удалось загрузить назначения." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const body = await readJsonBody(request);
  if (isJsonError(body)) return body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Ожидаются задачи и пользователи." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const puzzleIds = data.puzzleIds;
  const userIds = data.userIds;
  const note = typeof data.note === "string" ? data.note.trim() : "";
  const dueAt = data.dueAt === null || data.dueAt === "" ? null : data.dueAt;
  if (
    !Array.isArray(puzzleIds) || puzzleIds.length < 1 || puzzleIds.length > 100 ||
    !puzzleIds.every((id) => typeof id === "string" && validPuzzleId(id)) ||
    !Array.isArray(userIds) || userIds.length < 1 || userIds.length > 100 ||
    !userIds.every((id) => Number.isSafeInteger(id) && Number(id) > 0) ||
    note.length > 500 ||
    (dueAt !== null && (typeof dueAt !== "string" || !Number.isFinite(Date.parse(dueAt))))
  ) return Response.json({ error: "Проверьте выбранные задачи, пользователей, примечание и срок." }, { status: 400 });
  const uniquePuzzleIds = [...new Set(puzzleIds as string[])];
  const uniqueUserIds = [...new Set(userIds as number[])];

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const activePuzzles = await client.query(
      "SELECT id FROM puzzles WHERE id = ANY($1::text[]) AND is_active = TRUE FOR SHARE",
      [uniquePuzzleIds],
    );
    const activeUsers = await client.query(
      "SELECT id FROM users WHERE id = ANY($1::int[]) AND is_blocked = FALSE FOR SHARE",
      [uniqueUserIds],
    );
    if (activePuzzles.rowCount !== uniquePuzzleIds.length || activeUsers.rowCount !== uniqueUserIds.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Одна или несколько задач или учётных записей недоступны." }, { status: 400 });
    }
    const inserted = await client.query(
      `INSERT INTO puzzle_assignments (puzzle_id, user_id, assigned_by, note, due_at)
       SELECT p.puzzle_id, u.user_id, $3, $4, $5::timestamptz
       FROM unnest($1::text[]) AS p(puzzle_id)
       CROSS JOIN unnest($2::int[]) AS u(user_id)
       ON CONFLICT (puzzle_id, user_id) WHERE status = 'pending' DO NOTHING
       RETURNING id`,
      [uniquePuzzleIds, uniqueUserIds, staff.userId, note || null, dueAt],
    );
    await writePuzzleAudit(client, staff.userId, "puzzle.assignment.create", "puzzle_assignment", null, {
      puzzleIds: uniquePuzzleIds, userIds: uniqueUserIds, created: inserted.rowCount ?? 0,
    });
    await client.query("COMMIT");
    return Response.json({ created: inserted.rowCount ?? 0 });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle assignment creation rollback failed:", rollbackError);
      }
    }
    console.error("Admin puzzle assignment creation failed:", error);
    return Response.json({ error: "Не удалось создать назначения." }, { status: 500 });
  } finally {
    client?.release();
  }
}
