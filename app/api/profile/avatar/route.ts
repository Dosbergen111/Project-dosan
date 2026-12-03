import { getSession, SessionConfigurationError } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { pool } from "@/lib/db";
import type { PoolClient } from "pg";

const MAX_AVATAR_BYTES = 150 * 1024;
const MAX_REQUEST_CHARS = Math.ceil(MAX_AVATAR_BYTES * 4 / 3) + 128;

async function currentUserId() {
  try {
    const session = await getSession();
    return session?.userId ?? null;
  } catch (error) {
    if (error instanceof SessionConfigurationError) return "configuration-error";
    throw error;
  }
}

function isValidAvatarData(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_REQUEST_CHARS) return false;
  const match = value.match(/^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > MAX_AVATAR_BYTES || bytes.toString("base64") !== match[2]) return false;
  if (match[1] === "jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
}

export async function POST(request: Request) {
  const userId = await currentUserId();
  if (userId === "configuration-error") {
    return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
  }
  if (userId === null) return Response.json({ error: "Войдите, чтобы изменить фото профиля." }, { status: 401 });

  let raw: string;
  try {
    raw = await request.text();
  } catch (error) {
    console.error("Could not read profile avatar request:", error);
    return Response.json({ error: "Не удалось прочитать файл изображения." }, { status: 400 });
  }
  if (raw.length > MAX_REQUEST_CHARS) {
    return Response.json({ error: "Фото должно занимать не более 150 КБ." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw) as unknown;
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  const avatarData = typeof body === "object" && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>).avatarData
    : null;
  if (!isValidAvatarData(avatarData)) {
    return Response.json({ error: "Загрузите корректное JPEG- или WebP-фото размером до 150 КБ." }, { status: 400 });
  }

  return updateAvatar(userId, avatarData, true);
}

export async function GET() {
  const userId = await currentUserId();
  if (userId === "configuration-error") {
    return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
  }
  if (userId === null) return Response.json({ error: "Войдите, чтобы открыть фото профиля." }, { status: 401 });
  try {
    const result = await pool.query<{
      avatar_data: string | null;
      avatar_status: "none" | "pending" | "approved" | "rejected";
      avatar_updated_at: Date | null;
      is_blocked: boolean;
    }>(
      `SELECT avatar_data, avatar_status, avatar_updated_at, is_blocked
       FROM users WHERE id = $1`,
      [userId],
    );
    const profile = result.rows[0];
    if (!profile) return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    if (profile.is_blocked) return Response.json({ error: "Этот аккаунт заблокирован." }, { status: 403 });
    return Response.json({
      avatarData: profile.avatar_data,
      avatarStatus: profile.avatar_status,
      avatarUpdatedAt: profile.avatar_updated_at,
    });
  } catch (error) {
    console.error("Profile avatar lookup failed:", error);
    return Response.json({ error: "Не удалось загрузить фото профиля." }, { status: 500 });
  }
}

export async function DELETE() {
  const userId = await currentUserId();
  if (userId === "configuration-error") {
    return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
  }
  if (userId === null) return Response.json({ error: "Войдите, чтобы изменить фото профиля." }, { status: 401 });
  return updateAvatar(userId, null, false);
}

async function updateAvatar(userId: number, avatarData: string | null, submitted: boolean) {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query<{
      avatar_status: string;
      avatar_updated_at: Date;
    }>(
      `UPDATE users
       SET avatar_data = $1,
           avatar_status = $2,
           avatar_updated_at = NOW()
       WHERE id = $3 AND is_blocked = FALSE
       RETURNING avatar_status, avatar_updated_at`,
      [avatarData, submitted ? "pending" : "none", userId],
    );
    if (!result.rows[0]) {
      const user = await client.query<{ is_blocked: boolean }>(
        "SELECT is_blocked FROM users WHERE id = $1",
        [userId],
      );
      await client.query("ROLLBACK");
      if (!user.rows[0]) return Response.json({ error: "Пользователь не найден." }, { status: 404 });
      return Response.json({ error: "Этот аккаунт заблокирован." }, { status: 403 });
    }
    await writeAuditLog(
      client,
      userId,
      submitted ? "user.avatar.submit" : "user.avatar.delete",
      "user",
      String(userId),
      { avatarStatus: result.rows[0].avatar_status },
    );
    await client.query("COMMIT");
    return Response.json({
      avatarData,
      avatarStatus: result.rows[0].avatar_status,
      avatarUpdatedAt: result.rows[0].avatar_updated_at,
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Profile avatar rollback failed:", rollbackError);
      }
    }
    console.error("Profile avatar update failed:", error);
    return Response.json({ error: "Не удалось обновить фото профиля." }, { status: 500 });
  } finally {
    client?.release();
  }
}
