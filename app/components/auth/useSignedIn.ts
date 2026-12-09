"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";

// True once the browser holds a session; without one it sends the person to log in.
export function useSignedIn(): boolean {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) setSignedIn(true);
        else router.replace("/login");
      });
  }, [router]);

  return signedIn;
}
