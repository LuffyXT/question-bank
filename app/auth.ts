import { headers } from "next/headers";
import { env } from "cloudflare:workers";

// Login via Cloudflare Access (Zero Trust).
//
// A Cloudflare fica na frente do Site e mostra a tela de login (código por
// e-mail, Google, GitHub...). Só pedidos de quem passou pela política chegam
// aqui, sempre com o header `Cf-Access-Jwt-Assertion`. Este módulo confere a
// assinatura desse JWT com as chaves públicas da sua equipe, o emissor, a
// audiência (AUD) da aplicação e a validade. Sem configuração completa, o
// acesso é negado (falha fechada).

export type AppUser = {
  userId: string;
  email: string;
  displayName: string;
};

type Jwk = JsonWebKey & { kid?: string };
type JwtHeader = { alg?: string; kid?: string; typ?: string };
type JwtPayload = {
  aud?: string | string[];
  iss?: string;
  sub?: string;
  email?: string;
  exp?: number;
  nbf?: number;
  iat?: number;
  name?: string;
};

export type AccessConfig = {
  teamDomain: string;
  audience: string;
  allowedEmails: string[];
};

const ACCESS_JWT_HEADER = "cf-access-jwt-assertion";
const LOGOUT_PATH = "/cdn-cgi/access/logout";
const CLOCK_SKEW_SECONDS = 60;
const JWKS_TTL_MS = 10 * 60 * 1000;

let jwksCache: { url: string; keys: Jwk[]; fetchedAt: number } | null = null;
let warnedMissingConfig = false;

export async function getCurrentUser(): Promise<AppUser | null> {
  const requestHeaders = await headers();
  const token = requestHeaders.get(ACCESS_JWT_HEADER);

  if (!token) return localDevelopmentUser(requestHeaders);

  const config = readAccessConfig(env as Record<string, unknown>);
  if (!config) {
    if (!warnedMissingConfig) {
      warnedMissingConfig = true;
      console.error("auth", { category: "access_not_configured" });
    }
    return null;
  }

  return verifyAccessJwt(token, config);
}

export function signOutPath(): string {
  return LOGOUT_PATH;
}

export function readAccessConfig(
  source: Record<string, unknown>,
): AccessConfig | null {
  const rawDomain = typeof source.CF_ACCESS_TEAM_DOMAIN === "string" ? source.CF_ACCESS_TEAM_DOMAIN.trim() : "";
  const audience = typeof source.CF_ACCESS_AUD === "string" ? source.CF_ACCESS_AUD.trim() : "";
  if (!rawDomain || !audience) return null;

  const teamDomain = normalizeTeamDomain(rawDomain);
  if (!teamDomain) return null;

  const allowedEmails = (typeof source.AUTH_ALLOWED_EMAILS === "string" ? source.AUTH_ALLOWED_EMAILS : "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return { teamDomain, audience, allowedEmails };
}

export async function verifyAccessJwt(
  token: string,
  config: AccessConfig,
  now = Date.now(),
): Promise<AppUser | null> {
  const parts = token.split(".");
  if (parts.length !== 3 || token.length > 16_384) return null;

  const header = decodeJson<JwtHeader>(parts[0]);
  const payload = decodeJson<JwtPayload>(parts[1]);
  if (!header || !payload) return null;
  if (header.alg !== "RS256" || !header.kid) return null;

  const key = await findSigningKey(config.teamDomain, header.kid);
  if (!key) return null;

  const signature = base64UrlToBytes(parts[2]);
  if (!signature) return null;

  let valid = false;
  try {
    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: key.kty, n: key.n, e: key.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signature,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
  } catch {
    return null;
  }
  if (!valid) return null;

  const seconds = Math.floor(now / 1000);
  if (payload.iss !== config.teamDomain) return null;
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.audience)) return null;
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < seconds) return null;
  if (typeof payload.nbf === "number" && payload.nbf - CLOCK_SKEW_SECONDS > seconds) return null;

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email) return null;
  if (config.allowedEmails.length && !config.allowedEmails.includes(email)) return null;

  return {
    userId: typeof payload.sub === "string" && payload.sub ? payload.sub : email,
    email,
    displayName: typeof payload.name === "string" && payload.name ? payload.name : email,
  };
}

export function resetAccessKeyCache() {
  jwksCache = null;
}

async function findSigningKey(teamDomain: string, kid: string): Promise<Jwk | null> {
  const url = `${teamDomain}/cdn-cgi/access/certs`;
  const fresh = jwksCache && jwksCache.url === url && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS;
  if (fresh) {
    const cached = jwksCache!.keys.find((key) => key.kid === kid);
    if (cached) return cached;
  }
  // Chave desconhecida ou cache vencido: a Cloudflare troca as chaves
  // periodicamente, então busca a lista de novo uma vez.
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { keys?: Jwk[] };
    const keys = Array.isArray(body.keys) ? body.keys.filter((key) => key.kty === "RSA") : [];
    jwksCache = { url, keys, fetchedAt: Date.now() };
    return keys.find((key) => key.kid === kid) ?? null;
  } catch {
    return null;
  }
}

function normalizeTeamDomain(value: string): string | null {
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!url.hostname.endsWith(".cloudflareaccess.com")) return null;
  return `https://${url.hostname}`;
}

// Somente em `pnpm dev` (Vite) e só para pedidos vindos do próprio
// computador: permite testar o site sem a Cloudflare na frente. Nunca vale
// no build de produção.
function localDevelopmentUser(requestHeaders: Headers): AppUser | null {
  const isDev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV === true;
  if (!isDev || !devServerIsLoopbackOnly()) return null;
  const email = typeof (env as Record<string, unknown>).AUTH_DEV_EMAIL === "string"
    ? ((env as Record<string, unknown>).AUTH_DEV_EMAIL as string).trim().toLowerCase()
    : "";
  if (!email) return null;
  const host = (requestHeaders.get("host") ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) return null;
  return { userId: `dev:${email}`, email, displayName: email };
}

declare const __AUTH_DEV_LOOPBACK_ONLY__: boolean | undefined;

function devServerIsLoopbackOnly(): boolean {
  return typeof __AUTH_DEV_LOOPBACK_ONLY__ !== "undefined" && __AUTH_DEV_LOOPBACK_ONLY__ === true;
}

function decodeJson<T>(segment: string): T | null {
  const bytes = base64UrlToBytes(segment);
  if (!bytes) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" ? (value as T) : null;
  } catch {
    return null;
  }
}

function base64UrlToBytes(segment: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) return null;
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "=");
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}
