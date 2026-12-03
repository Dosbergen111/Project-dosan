import { pool } from "@/lib/db";
import type { PoolClient } from "pg";

const MINUTES_SINCE_UPDATE =
  "FLOOR(EXTRACT(EPOCH FROM (NOW() - last_energy_update)) / 60)";

type QueryExecutor = Pick<PoolClient, "query">;

export class EnergyError extends Error {
  constructor(
    readonly code: "NOT_FOUND" | "BLOCKED" | "EMPTY",
  ) {
    super(code);
    this.name = "EnergyError";
  }
}

export type EnergySpendKind = "computer" | "daily" | "online-create" | "online-join";

export async function regenerateEnergy(
  userId: number,
  executor: QueryExecutor = pool,
): Promise<void> {
  await executor.query(
    `UPDATE users SET
       energy = LEAST(5, energy + (${MINUTES_SINCE_UPDATE} / 30)::int),
       last_energy_update = CASE
         WHEN energy + (${MINUTES_SINCE_UPDATE} / 30)::int >= 5 THEN NOW()
         ELSE last_energy_update + ((${MINUTES_SINCE_UPDATE} / 30)::int * 30) * INTERVAL '1 minute'
       END
     WHERE id = $1 AND energy < 5 AND ${MINUTES_SINCE_UPDATE} >= 30`,
    [userId],
  );
}

export async function chargeEnergy(
  executor: QueryExecutor,
  userId: number,
  requestKey: string,
  kind: EnergySpendKind,
): Promise<{ energy: number; isPremium: boolean; charged: boolean }> {
  await regenerateEnergy(userId, executor);
  const account = await executor.query<{
    energy: number;
    is_premium: boolean;
    is_blocked: boolean;
  }>(
    "SELECT energy, is_premium, is_blocked FROM users WHERE id = $1 FOR UPDATE",
    [userId],
  );
  const user = account.rows[0];
  if (!user) throw new EnergyError("NOT_FOUND");
  if (user.is_blocked) throw new EnergyError("BLOCKED");
  const previous = await executor.query(
    "SELECT 1 FROM energy_spends WHERE user_id = $1 AND request_key = $2",
    [userId, requestKey],
  );
  if (previous.rows.length) {
    return {
      energy: Number(user.energy),
      isPremium: user.is_premium,
      charged: false,
    };
  }
  if (user.is_premium) {
    await executor.query(
      "INSERT INTO energy_spends (user_id, request_key, kind, amount) VALUES ($1, $2, $3, 0)",
      [userId, requestKey, kind],
    );
    return { energy: Number(user.energy), isPremium: true, charged: false };
  }
  if (Number(user.energy) <= 0) throw new EnergyError("EMPTY");

  const updated = await executor.query<{ energy: number }>(
    "UPDATE users SET energy = energy - 1, last_energy_update = NOW() WHERE id = $1 RETURNING energy",
    [userId],
  );
  await executor.query(
    "INSERT INTO energy_spends (user_id, request_key, kind, amount) VALUES ($1, $2, $3, 1)",
    [userId, requestKey, kind],
  );
  return { energy: Number(updated.rows[0].energy), isPremium: false, charged: true };
}
