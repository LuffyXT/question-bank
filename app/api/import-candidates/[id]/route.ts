import { proxyDomainRequest } from "@/lib/server/banco-api";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) { return proxyDomainRequest(request); }
