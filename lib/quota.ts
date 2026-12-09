import type pg from "pg";
import { withDatabase } from "@/lib/db/client";

// Daily caps (ARCHITECTURE §6 and §11). Each statement takes a slot only while there is one left, so two
// requests at once can't both slip past a cap. `day` is the UTC date. The caps live in app_settings
// (the admin panel shows them) and the same statement reads them, so a change applies to the next
// request without a deploy. The defaults here only matter if a row is missing.

type CapKey = "user_daily_turn_cap" | "user_daily_photo_cap" | "global_daily_turn_cap" | "demo_session_turn_cap" | "demo_daily_turn_cap";
const DEFAULT_CAPS: Record<CapKey, number> = {
  user_daily_turn_cap: 60,
  user_daily_photo_cap: 20,
  global_daily_turn_cap: 400,
  demo_session_turn_cap: 20,
  demo_daily_turn_cap: 500,
};

// The cap in SQL: parameter `key` names the setting, the next one is its default.
function cap(key: number): string {
  return `coalesce((select value from public.app_settings where key = $${key}), $${key + 1})`;
}

// Per account.
async function take(column: "turns" | "photos", userId: string, day: string, key: CapKey): Promise<boolean> {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(
      `insert into public.user_quota (user_id, day, ${column}) values ($1, $2, 1)
       on conflict (user_id, day) do update set ${column} = public.user_quota.${column} + 1
         where public.user_quota.${column} < ${cap(3)}
       returning ${column}`,
      [userId, day, key, DEFAULT_CAPS[key]],
    );
    return (rowCount ?? 0) > 0;
  });
}

// For everybody at once: account turns (`turn`) or demo turns (`demo`).
async function takeGlobal(client: pg.Client, scope: "turn" | "demo", day: string, key: CapKey): Promise<boolean> {
  const { rowCount } = await client.query(
    `insert into public.daily_usage (day, scope, count) values ($1, $2, 1)
     on conflict (day, scope) do update set count = public.daily_usage.count + 1
       where public.daily_usage.count < ${cap(3)}
     returning count`,
    [day, scope, key, DEFAULT_CAPS[key]],
  );
  return (rowCount ?? 0) > 0;
}

export const takeTurn = (userId: string, day: string) => take("turns", userId, day, "user_daily_turn_cap");
export const takePhoto = (userId: string, day: string) => take("photos", userId, day, "user_daily_photo_cap");
export const takeGlobalTurn = (day: string) => withDatabase((client) => takeGlobal(client, "turn", day, "global_daily_turn_cap"));

// A demo turn takes a slot from its session (alive 24 h) and from the demo's global cap, or from neither.
export async function takeDemoTurn(sessionId: string, day: string): Promise<boolean> {
  return withDatabase(async (client) => {
    await client.query("begin");
    try {
      const session = await client.query(
        `update public.demo_sessions set turns = turns + 1
         where id = $1 and turns < ${cap(2)} and created_at > now() - interval '24 hours'
         returning turns`,
        [sessionId, "demo_session_turn_cap", DEFAULT_CAPS.demo_session_turn_cap],
      );
      const ok = (session.rowCount ?? 0) > 0 && (await takeGlobal(client, "demo", day, "demo_daily_turn_cap"));
      await client.query(ok ? "commit" : "rollback");
      return ok;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    }
  });
}
