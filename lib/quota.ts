import type pg from "pg";
import { withDatabase } from "@/lib/db/client";
import { intEnv } from "@/lib/env";

// Daily caps (ARCHITECTURE §6 and §11). Each statement takes a slot only while there is one left, so two
// requests at once can't both slip past a cap. `day` is the UTC date.

// Per account.
async function take(column: "turns" | "photos", userId: string, day: string, cap: number): Promise<boolean> {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(
      `insert into public.user_quota (user_id, day, ${column}) values ($1, $2, 1)
       on conflict (user_id, day) do update set ${column} = public.user_quota.${column} + 1
         where public.user_quota.${column} < $3
       returning ${column}`,
      [userId, day, cap],
    );
    return (rowCount ?? 0) > 0;
  });
}

// For everybody at once: account turns (`turn`) or demo turns (`demo`).
async function takeGlobal(client: pg.Client, scope: "turn" | "demo", day: string, cap: number): Promise<boolean> {
  const { rowCount } = await client.query(
    `insert into public.daily_usage (day, scope, count) values ($1, $2, 1)
     on conflict (day, scope) do update set count = public.daily_usage.count + 1
       where public.daily_usage.count < $3
     returning count`,
    [day, scope, cap],
  );
  return (rowCount ?? 0) > 0;
}

export const takeTurn = (userId: string, day: string) => take("turns", userId, day, intEnv("USER_DAILY_TURN_CAP", 60));
export const takePhoto = (userId: string, day: string) => take("photos", userId, day, intEnv("USER_DAILY_PHOTO_CAP", 20));
export const takeGlobalTurn = (day: string) =>
  withDatabase((client) => takeGlobal(client, "turn", day, intEnv("GLOBAL_DAILY_TURN_CAP", 400)));

// A demo turn takes a slot from its session (alive 24 h) and from the demo's global cap, or from neither.
export async function takeDemoTurn(sessionId: string, day: string): Promise<boolean> {
  return withDatabase(async (client) => {
    await client.query("begin");
    try {
      const session = await client.query(
        `update public.demo_sessions set turns = turns + 1
         where id = $1 and turns < $2 and created_at > now() - interval '24 hours'
         returning turns`,
        [sessionId, intEnv("DEMO_SESSION_TURN_CAP", 20)],
      );
      const ok = (session.rowCount ?? 0) > 0 && (await takeGlobal(client, "demo", day, intEnv("DEMO_DAILY_TURN_CAP", 500)));
      await client.query(ok ? "commit" : "rollback");
      return ok;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    }
  });
}
