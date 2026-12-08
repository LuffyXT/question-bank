// Invoked only after Worker bearer authentication; the Site Worker gate checks
// the Google session before forwarding. Never use this shim in the Site bundle.
// Demo sessions never get here: the Site proxy answers them from lib/demo.
export async function getSessionUser() { return { email: "authenticated-site", role: "owner" as const }; }
