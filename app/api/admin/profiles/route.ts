import { requirePuzzleModerator } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { pool } from "@/lib/db";
import type { PoolClient } from "pg";

const PAGE_SIZE = 20;

export async function GET(request: Request) {
  const moderator = await requirePuzzleModerator();
  if (moderator instanceof Response) return moderator;
  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1");
  const rawStatus = url.searchParams.get("status") ?? "pending";
  const status = rawStatus === "approved" || rawStatus === "all" ? rawStatus : "pending";

  if (!Number.isSafeInteger(page) || page < 1 || page > 100_000) {
    return Response.json({ error: "Некорректный номер страницы." }, { status: 400 });
  }

  const whereClause =
    status === "pending"
      ? "WHERE avatar_data IS NOT NULL AND avatar_status = 'pending'"
      : status === "approved"
        ? "WHERE avatar_data IS NOT NULL AND avatar_status = 'approved'"
        : "WHERE avatar_data IS NOT NULL";

  try {
    const [profiles, count, stats] = await Promise.all([
      pool.query(
        `SELECT id, username, display_name, country, about,
                avatar_data AS "avatarData", avatar_status AS "avatarStatus",
                avatar_updated_at AS "avatarUpdatedAt"
         FROM users
         ${whereClause}
         ORDER BY CASE avatar_status WHEN 'pending' THEN 0 ELSE 1 END,
                  avatar_updated_at DESC NULLS LAST, id DESC
         LIMIT $1 OFFSET $2`,
        [PAGE_SIZE, (page - 1) * PAGE_SIZE],
      ),
      pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM users ${whereClause}`,
      ),
      pool.query<{ pending: number; approved: number; all: number }>(
        `SELECT
           COUNT(*) FILTER (WHERE avatar_status = 'pending')::int AS pending,
           COUNT(*) FILTER (WHERE avatar_status = 'approved')::int AS approved,
           COUNT(*)::int AS all
         FROM users
         WHERE avatar_data IS NOT NULL`,
      ),
    ]);
    return Response.json({
      profiles: profiles.rows,
      page,
      totalPages: Math.ceil(Number(count.rows[0]?.total ?? 0) / PAGE_SIZE),
      counts: stats.rows[0] ?? { pending: 0, approved: 0, all: 0 },
    });
  } catch (error) {
    console.error("Admin profile moderation list failed:", error);
    return Response.json({ error: "Не удалось загрузить фото профилей." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const moderator = await requirePuzzleModerator();
  if (moderator instanceof Response) return moderator;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Некорректные данные модерации." }, { status: 400 });
  }
  const { userId, decision } = body as Record<string, unknown>;
  if (
    !Number.isSafeInteger(userId) ||
    Number(userId) < 1 ||
    (decision !== "approve" && decision !== "reject")
  ) {
    return Response.json({ error: "Укажите пользователя и решение модерации." }, { status: 400 });
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query<{ id: number; username: string }>(
      decision === "approve"
        ? `UPDATE users SET avatar_status = 'approved', avatar_updated_at = NOW()
           WHERE id = $1 AND avatar_data IS NOT NULL
           RETURNING id, username`
        : `UPDATE users SET avatar_data = NULL, avatar_status = 'rejected',
                            avatar_updated_at = NOW()
           WHERE id = $1 AND avatar_data IS NOT NULL
           RETURNING id, username`,
      [Number(userId)],
    );
    const profile = result.rows[0];
    if (!profile) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Фото профиля не найдено." }, { status: 404 });
    }
    await writeAuditLog(
      client,
      moderator.userId,
      decision === "approve" ? "user.avatar.approve" : "user.avatar.reject",
      "user",
      String(profile.id),
      { username: profile.username, decision },
    );
    await client.query("COMMIT");
    return Response.json({ success: true, username: profile.username });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Admin profile moderation rollback failed:", rollbackError);
      }
    }
    console.error("Admin profile moderation failed:", error);
    return Response.json({ error: "Не удалось изменить статус фото." }, { status: 500 });
  } finally {
    client?.release();
  }
}