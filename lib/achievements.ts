import type { PoolClient } from "pg";

async function award(client: PoolClient, userId: number, codes: string[]) {
  for (const code of codes) {
    await client.query(
      `INSERT INTO user_achievements (user_id, code)
       SELECT $1, code FROM achievements WHERE code = $2
       ON CONFLICT (user_id, code) DO NOTHING`,
      [userId, code],
    );
  }
}

export async function awardGameAchievements(client: PoolClient, userId: number) {
  const result = await client.query<{ played: string; wins: string }>(
    `SELECT COUNT(*) FILTER (WHERE is_verified)::text AS played,
            COUNT(*) FILTER (WHERE is_verified AND result = 'win')::text AS wins
     FROM gamehistory WHERE userid = $1`,
    [userId],
  );
  const played = Number(result.rows[0]?.played ?? 0);
  const wins = Number(result.rows[0]?.wins ?? 0);
  const codes: string[] = [];

  if (played >= 1) codes.push("first_game");
  if (played >= 10) codes.push("ten_games");
  if (played >= 100) codes.push("hundred_games");
  if (wins >= 1) codes.push("first_win");
  if (wins >= 10) codes.push("ten_wins");
  if (wins >= 100) codes.push("hundred_wins");
  await award(client, userId, codes);
}

export async function awardPuzzleAchievements(client: PoolClient, userId: number) {
  const result = await client.query<{ solved: string }>(
    "SELECT COUNT(DISTINCT puzzle_id)::text AS solved FROM puzzle_attempts WHERE user_id = $1 AND solved = TRUE",
    [userId],
  );
  const solved = Number(result.rows[0]?.solved ?? 0);
  const codes: string[] = [];

  if (solved >= 1) codes.push("first_puzzle");
  if (solved >= 10) codes.push("ten_puzzles");
  if (solved >= 50) codes.push("fifty_puzzles");
  await award(client, userId, codes);
}

export async function awardPremiumAchievement(client: PoolClient, userId: number) {
  await award(client, userId, ["premium_member"]);
}
