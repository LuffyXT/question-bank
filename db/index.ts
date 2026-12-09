import { env } from "cloudflare:workers";

export function getD1() {
  if (!env.DB) {
    throw new Error("Banco de dados temporariamente indisponível.");
  }

  return env.DB;
}
