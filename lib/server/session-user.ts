import { headers } from "next/headers";
import { USER_EMAIL_HEADER, USER_ROLE_HEADER, type SessionRole } from "@/site/auth";

export type SessionUser = { email: string; role: SessionRole };

// The Site Worker gate (site/worker.ts) strips any client-sent identity header,
// verifies the session cookie and only then sets USER_EMAIL_HEADER and
// USER_ROLE_HEADER. Fail-closed: anything but an explicit "owner" is treated as
// a demo session, which never reaches the API Worker. Server-only.
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await headers();
  const email = store.get(USER_EMAIL_HEADER);
  if (!email) return null;
  return { email, role: store.get(USER_ROLE_HEADER) === "owner" ? "owner" : "demo" };
}

/** True when the verified session is a read-only demo session. */
export async function isDemoSession(): Promise<boolean> {
  return (await getSessionUser())?.role === "demo";
}
