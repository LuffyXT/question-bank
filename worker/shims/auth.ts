// Invoked only after Worker bearer authentication; the Site Worker gate checks
// the Google session before forwarding. Never use this shim in the Site bundle.
export async function getSessionUser() { return { email: "authenticated-site" }; }
