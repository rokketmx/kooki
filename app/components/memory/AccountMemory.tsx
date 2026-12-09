"use client";

import { useTranslations } from "next-intl";
import { useSignedIn } from "../auth/useSignedIn";
import { MemoryView } from "./MemoryView";
import { accountSource } from "./source";

// "Mi memoria" for a signed-in person: their documents in the backend.
export function AccountMemory() {
  const tAuth = useTranslations("Auth");
  const signedIn = useSignedIn();
  if (!signedIn) return <p role="status">{tAuth("checking")}</p>;
  return <MemoryView source={accountSource} />;
}
