import { withDatabase } from "@/lib/db/client";
import { PRIVACY_VERSION } from "@/lib/memory/profile";

// Records B2 (18+) and B6 (consent for data that can reveal health) with the database's clock.
// Onboarding again on the same notice keeps the first timestamps; a new notice version records a
// fresh consent. Owner connection: public.consents has no write grant for users, so nobody can stamp their own.
// userId must come from the server's session read (lib/auth/server.ts), never from the request body.
export async function recordConsent(userId: string): Promise<void> {
  await withDatabase((client) =>
    client.query(
      `insert into public.consents (user_id, adult_confirmed_at, sensitive_consent_at, privacy_version)
       values ($1, now(), now(), $2)
       on conflict (user_id) do update
         set adult_confirmed_at = now(), sensitive_consent_at = now(),
             privacy_version = excluded.privacy_version, updated_at = now()
         where public.consents.privacy_version <> excluded.privacy_version`,
      [userId, PRIVACY_VERSION],
    ),
  );
}

// Someone who already went through onboarding accepts the current notice: only B6 gets a new timestamp,
// and B2 (18+) keeps the one from when they confirmed it. False when there is nothing to renew (no
// earlier consent or no profile), so they go through the cards. Accepting the same notice twice keeps
// the first timestamp.
export async function renewConsent(userId: string): Promise<boolean> {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(
      `update public.consents
          set sensitive_consent_at = case when privacy_version = $2 then sensitive_consent_at else now() end,
              privacy_version = $2, updated_at = now()
        where user_id = $1
          and exists (select 1 from public.memory_docs where user_id = $1 and doc = 'profile_rules')`,
      [userId, PRIVACY_VERSION],
    );
    return rowCount === 1;
  });
}
