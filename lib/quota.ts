import { withDatabase } from "@/lib/db/client";
import { intEnv } from "@/lib/env";

// Per-account daily cap on AI turns (ARCHITECTURE §11). One statement takes a slot only while there
// is one left, so two turns at once can't both slip past the cap. `day` is the UTC date.
export async function takeTurn(userId: string, day: string): Promise<boolean> {
  const cap = intEnv("USER_DAILY_TURN_CAP", 60);
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(
      `insert into public.user_quota (user_id, day, turns) values ($1, $2, 1)
       on conflict (user_id, day) do update set turns = public.user_quota.turns + 1
         where public.user_quota.turns < $3
       returning turns`,
      [userId, day, cap],
    );
    return (rowCount ?? 0) > 0;
  });
}
