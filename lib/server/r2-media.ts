import { env } from "cloudflare:workers";
import { AwsClient } from "aws4fetch";

function connection() {
  const { R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET_NAME, R2_REGION } = env;
  if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_ENDPOINT || !R2_BUCKET_NAME || !R2_REGION) throw new Error("R2 indisponível.");
  const endpoint = new URL(R2_ENDPOINT);
  if (endpoint.protocol !== "https:" || !/^[0-9a-f]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint.hostname)
    || endpoint.pathname !== "/" || endpoint.search || endpoint.hash || endpoint.port || endpoint.username || endpoint.password
    || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(R2_BUCKET_NAME)) throw new Error("Configuração do R2 inválida.");
  return {
    client: new AwsClient({ accessKeyId:R2_ACCESS_KEY_ID, secretAccessKey:R2_SECRET_ACCESS_KEY, service:"s3", region:R2_REGION, retries:0 }),
    base: `${endpoint.origin}/${R2_BUCKET_NAME}/`,
  };
}

export async function requestMediaObject(key: string, method: "PUT"|"GET"|"DELETE", body?: ArrayBuffer, mimeType?: string) {
  if (!/^(questions|base-texts|candidates|import-base-texts)\/\d+\/[\da-f-]+\.(png|jpg|webp)$/.test(key)) throw new Error("Chave de mídia inválida.");
  const { client, base } = connection();
  const signed = await client.sign(base + key, {
    method,
    ...(body ? { body, headers: { "content-type": mimeType || "application/octet-stream" } } : {}),
    signal: AbortSignal.timeout(30000),
  });
  return fetch(signed);
}

export async function listMediaObjectKeys(prefix:string):Promise<string[]> {
  if(!["questions/","base-texts/","candidates/","import-base-texts/"].includes(prefix))throw new Error("Prefixo inválido.");
  const {client,base}=connection();
  const keys:string[]=[];
  let cursor="";
  for(let page=0;page<20;page++){
    const url=new URL(base);url.searchParams.set("list-type","2");url.searchParams.set("prefix",prefix);url.searchParams.set("max-keys","1000");
    if(cursor)url.searchParams.set("continuation-token",cursor);
    const signed=await client.sign(url,{method:"GET",signal:AbortSignal.timeout(30000)});
    const response=await fetch(signed);
    if(!response.ok)throw new Error("Não foi possível consultar objetos no R2.");
    const xml=await response.text();
    for(const match of xml.matchAll(/<Key>([^<]+)<\/Key>/g))keys.push(match[1].replaceAll("&amp;","&"));
    const truncated=/<IsTruncated>true<\/IsTruncated>/.test(xml);
    if(!truncated)return keys;
    cursor=xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/)?.[1]?.replaceAll("&amp;","&")||"";
    if(!cursor)throw new Error("Paginação do R2 incompleta.");
  }
  throw new Error("Muitas imagens para uma única auditoria; execute em lotes.");
}
