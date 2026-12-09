import { withDatabase } from "@/lib/db/client";
import { intEnv } from "@/lib/env";

// Per-account daily caps (ARCHITECTURE §11). One statement takes a slot only while there is one left,
// so two requests at once can't both slip past the cap. `day` is the UTC date.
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

export const takeTurn = (userId: string, day: string) => take("turns", userId, day, intEnv("USER_DAILY_TURN_CAP", 60));
export const takePhoto = (userId: string, day: string) => take("photos", userId, day, intEnv("USER_DAILY_PHOTO_CAP", 20));
