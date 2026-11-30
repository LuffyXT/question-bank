// Invoked only after Worker bearer authentication; the Site checks the real
// ChatGPT owner before forwarding. Never use this shim in the Site bundle.
export async function getChatGPTUser() { return { userId: "authenticated-site" }; }
