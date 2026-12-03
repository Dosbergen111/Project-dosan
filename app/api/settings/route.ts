import { getSession, SessionConfigurationError } from "@/lib/auth";
import { pool } from "@/lib/db";
import { normalizeAppearance } from "@/lib/appearance/schema";
import { writeAuditLog } from "@/lib/audit";
import type { PoolClient } from "pg";

const MAX_SETTINGS_BYTES = 4096;

type SettingsRow = {
  is_premium: boolean;
  is_blocked: boolean;
  appearance: unknown;
  updatedAt: Date | string | null;
};

async function getAccountSettings(userId: number): Promise<SettingsRow | undefined> {
  const result = await pool.query<SettingsRow>(
    `SELECT u.is_premium, u.is_blocked, s.data->'appearance' AS appearance,
            s.updated_at AS "updatedAt"
     FROM users u
     LEFT JOIN user_settings s ON s.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );
  return result.rows[0];
}

async function sessionUserId(): Promise<number | Response> {
  try {
    const session = await getSession();
    if (!session) return Response.json({ error: "Войдите, чтобы синхронизировать оформление." }, { status: 401 });
    return session.userId;
  } catch (error) {
    if (error instanceof SessionConfigurationError) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    throw error;
  }
}

export async function GET() {
  const userId = await sessionUserId();
  if (userId instanceof Response) return userId;
  try {
    const row = await getAccountSettings(userId);
    if (!row || row.is_blocked) {
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }
    const appearance = row.appearance === null
      ? null
      : normalizeAppearance(row.appearance, row.is_premium);
    if (row.appearance !== null && appearance === null) {
      if (process.env.NODE_ENV === "development") {
        console.warn(`Ignoring invalid stored appearance settings for user ${userId}.`);
      }
    }
    return Response.json({
      appearance,
      updatedAt: row.updatedAt,
    });
  } catch (error) {
    console.error("Could not load appearance settings:", error);
    return Response.json({ error: "Не удалось загрузить оформление." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_SETTINGS_BYTES) {
    return Response.json({ error: "Настройки оформления не должны превышать 4 КБ." }, { status: 413 });
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_SETTINGS_BYTES) {
      return Response.json({ error: "Настройки оформления не должны превышать 4 КБ." }, { status: 413 });
    }
    body = JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Некорректный JSON." }, { status: 400 });
    }
    console.error("Could not read appearance settings request:", error);
    return Response.json({ error: "Не удалось прочитать настройки оформления." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(body, "appearance")
  ) {
    return Response.json({ error: "Ожидался объект appearance." }, { status: 400 });
  }

  const userId = await sessionUserId();
  if (userId instanceof Response) return userId;
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const accountResult = await client.query<{ is_premium: boolean; is_blocked: boolean }>(
      "SELECT is_premium, is_blocked FROM users WHERE id = $1 FOR UPDATE",
      [userId],
    );
    const account = accountResult.rows[0];
    if (!account || account.is_blocked) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }

    const appearance = normalizeAppearance(
      (body as { appearance: unknown }).appearance,
      account.is_premium,
    );
    if (!appearance) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Структура оформления не прошла проверку." }, { status: 400 });
    }
    const appearanceJson = JSON.stringify(appearance);
    if (new TextEncoder().encode(appearanceJson).byteLength > MAX_SETTINGS_BYTES) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Настройки оформления не должны превышать 4 КБ." }, { status: 413 });
    }

    const result = await client.query<{ appearance: unknown; updatedAt: Date }>(
      `INSERT INTO user_settings (user_id, data, updated_at)
       VALUES ($1, jsonb_build_object('appearance', $2::jsonb), NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET data = jsonb_set(
             CASE WHEN jsonb_typeof(user_settings.data) = 'object'
               THEN user_settings.data ELSE '{}'::jsonb END,
             '{appearance}', $2::jsonb, TRUE
           ),
           updated_at = NOW()
       RETURNING data->'appearance' AS appearance, updated_at AS "updatedAt"`,
      [userId, appearanceJson],
    );
    await writeAuditLog(client, userId, "user.settings.update", "user_settings", String(userId), {
      version: appearance.version,
    });
    await client.query("COMMIT");
    return Response.json(result.rows[0]);
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Appearance update rollback failed:", rollbackError);
      }
    }
    console.error("Could not save appearance settings:", error);
    return Response.json({ error: "Не удалось сохранить оформление." }, { status: 500 });
  } finally {
    client?.release();
  }
}
