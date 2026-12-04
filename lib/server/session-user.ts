import { headers } from "next/headers";
import { USER_EMAIL_HEADER } from "@/site/auth";

export type SessionUser = { email: string };

// The Site Worker gate (site/worker.ts) strips any client-sent identity header,
// verifies the session cookie and only then sets USER_EMAIL_HEADER. Server-only.
export async function getSessionUser(): Promise<SessionUser | null> {
  const email = (await headers()).get(USER_EMAIL_HEADER);
  return email ? { email } : null;
}
