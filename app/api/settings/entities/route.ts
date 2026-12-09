import { proxyDomainRequest } from "@/lib/server/api-proxy";

export const dynamic = "force-dynamic";

export async function GET(request: Request) { return proxyDomainRequest(request); }
export async function POST(request: Request) { return proxyDomainRequest(request); }
export async function PATCH(request: Request) { return proxyDomainRequest(request); }
export async function DELETE(request: Request) { return proxyDomainRequest(request); }
