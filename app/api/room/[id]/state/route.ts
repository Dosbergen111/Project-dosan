import { getRoom, roomPlayer, roomState, touchRoom } from "@/lib/rooms";
import { pool } from "@/lib/db";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[a-f0-9]{12}$/i.test(id)) {
    return Response.json({ error: "Некорректный код комнаты." }, { status: 400 });
  }
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!/^[a-f0-9]{48}$/i.test(token)) {
    return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
  }

  try {
    const room = await getRoom(id);
    if (!room) return Response.json({ error: "Комната не найдена." }, { status: 404 });
    const player = roomPlayer(room, token);
    if (!player) return Response.json({ error: "Недействительный ключ игрока." }, { status: 403 });
    await touchRoom(pool, room, player);
    return Response.json({ state: roomState(room, player.token) });
  } catch (error) {
    console.error("Room state lookup failed:", error);
    return Response.json({ error: "Не удалось загрузить комнату." }, { status: 500 });
  }
}
