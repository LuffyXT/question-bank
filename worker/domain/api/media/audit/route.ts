import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/session-user";
import { getD1 } from "@/db";
import { compareMediaKeys } from "@/lib/media-audit";
import { listMediaObjectKeys } from "@/lib/server/r2-media";

export const dynamic="force-dynamic";

// Explicit read-only check: no object or real data is changed.
export async function GET(){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  try{
    const db=await getD1().prepare("SELECT object_key AS objectKey FROM media_assets").all<{objectKey:string}>();
    const storage=(await Promise.all(["questions/","base-texts/","candidates/","import-base-texts/"].map(listMediaObjectKeys))).flat();
    const result=compareMediaKeys((db.results??[]).map((row)=>row.objectKey),storage);
    return NextResponse.json({ok:!result.objectsWithoutMetadata.length&&!result.metadataWithoutObject.length,objectsWithoutMetadata:result.objectsWithoutMetadata.length,metadataWithoutObject:result.metadataWithoutObject.length},{headers:{"cache-control":"private,no-store"}});
  }catch{return NextResponse.json({error:"A auditoria de mídia não pôde ser concluída. Nenhum dado foi alterado."},{status:503});}
}
