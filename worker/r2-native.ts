import { env } from "cloudflare:workers";

const validKey = /^(questions|base-texts|candidates|import-base-texts)\/\d+\/[\da-f-]+\.(png|jpg|webp)$/;

export async function requestMediaObject(key: string, method: "PUT" | "GET" | "DELETE", body?: ArrayBuffer, mimeType?: string) {
  if (!validKey.test(key)) throw new Error("Chave de mídia inválida.");
  if (!env.MEDIA) throw new Error("R2 indisponível.");
  if (method === "PUT") {
    if (!body || !mimeType || body.byteLength > 8 * 1024 * 1024) throw new Error("Imagem inválida.");
    const object = await env.MEDIA.put(key, body, { httpMetadata: { contentType: mimeType } });
    return new Response(null, { status: object ? 200 : 502 });
  }
  if (method === "DELETE") {
    await env.MEDIA.delete(key);
    return new Response(null, { status: 204 });
  }
  const object = await env.MEDIA.get(key);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, { headers: { etag: object.httpEtag } });
}

export async function listMediaObjectKeys(prefix: string): Promise<string[]> {
  if (!["questions/", "base-texts/", "candidates/", "import-base-texts/"].includes(prefix)) throw new Error("Prefixo inválido.");
  if (!env.MEDIA) throw new Error("R2 indisponível.");
  const keys: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const batch: R2Objects = await env.MEDIA.list({ prefix, limit: 1000, cursor });
    keys.push(...batch.objects.map((object) => object.key));
    if (!batch.truncated) return keys;
    cursor = batch.cursor;
    if (!cursor) throw new Error("Paginação do R2 incompleta.");
  }
  throw new Error("Muitas imagens para uma única auditoria; execute em lotes.");
}
