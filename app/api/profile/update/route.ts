import { getSession, SessionConfigurationError } from "@/lib/auth";
import { pool } from "@/lib/db";
import { PROFILE_COUNTRIES } from "@/lib/profile-countries";

export async function PUT(request: Request) {
  let session;
  try {
    session = await getSession();
  } catch (error) {
    if (error instanceof SessionConfigurationError) {
      return Response.json({ error: "На сервере не настроена авторизация." }, { status: 500 });
    }
    throw error;
  }
  if (!session) {
    return Response.json({ error: "Войдите, чтобы изменить профиль." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Некорректные данные профиля." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const { displayName, country, about } = data;
  if (
    typeof displayName !== "string" ||
    displayName.length > 30 ||
    typeof country !== "string" ||
    country.length > 40 ||
    (country !== "" && !PROFILE_COUNTRIES.some((allowedCountry) => allowedCountry === country)) ||
    typeof about !== "string" ||
    about.length > 200
  ) {
    return Response.json(
      { error: "Проверьте поля: имя — до 30 символов, страна — из списка, «О себе» — до 200 символов." },
      { status: 400 },
    );
  }

  try {
    const result = await pool.query(
      `UPDATE users
       SET display_name = $1, country = $2, about = $3
       WHERE id = $4
       RETURNING display_name AS "displayName", country, about`,
      [displayName.trim() || null, country || null, about.trim() || null, session.userId],
    );
    if (!result.rows.length) {
      return Response.json({ error: "Пользователь не найден." }, { status: 404 });
    }
    return Response.json({ profile: result.rows[0] });
  } catch (error) {
    console.error("Profile update error:", error);
    return Response.json({ error: "Не удалось сохранить профиль." }, { status: 500 });
  }
}
