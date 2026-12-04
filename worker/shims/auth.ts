// Invoked only after Worker bearer authentication; the Site checks the real
// signed-in user (Cloudflare Access) before forwarding. Never use this shim in
// the Site bundle.
export async function getCurrentUser() { return { userId: "authenticated-site" }; }
