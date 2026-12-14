"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";
import { knownAccount } from "../capture/outbox";

// True once the browser holds a session; without one it sends the person to log in. When the session
// can't be checked (no connection), whoever was in on this phone stays in: there's only their capture box
// to use, and the server checks the session on every request.
export function useSignedIn(): boolean {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const settle = (isIn: boolean) => (isIn ? setSignedIn(true) : router.replace("/login"));
    backend()
      .auth.getSession()
      .then(({ data, error }) => settle(!!data.session || (!!error && knownAccount() !== null)))
      .catch(() => settle(knownAccount() !== null));
  }, [router]);

  return signedIn;
}
