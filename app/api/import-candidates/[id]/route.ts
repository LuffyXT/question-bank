import { proxyDomainRequest } from "@/lib/server/api-proxy";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) { return proxyDomainRequest(request); }
