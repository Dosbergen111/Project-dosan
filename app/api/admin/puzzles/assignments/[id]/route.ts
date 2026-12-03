import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";
import { writePuzzleAudit } from "@/lib/puzzle-admin";
import type { PoolClient } from "pg";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) {
    return Response.json({ error: "Некорректный ID назначения." }, { status: 400 });
  }
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE puzzle_assignments SET status = 'skipped'
       WHERE id = $1 AND status = 'pending' RETURNING puzzle_id, user_id`,
      [id],
    );
    const assignment = result.rows[0] as { puzzle_id: string; user_id: number } | undefined;
    if (!assignment) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Активное назначение не найдено." }, { status: 404 });
    }
    await writePuzzleAudit(client, staff.userId, "puzzle.assignment.revoke", "puzzle_assignment", String(id), {
      puzzleId: assignment.puzzle_id,
      userId: assignment.user_id,
    });
    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle assignment revocation rollback failed:", rollbackError);
      }
    }
    console.error("Admin puzzle assignment revocation failed:", error);
    return Response.json({ error: "Не удалось отозвать назначение." }, { status: 500 });
  } finally {
    client?.release();
  }
}
