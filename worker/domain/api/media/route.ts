import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/session-user";
import { getD1 } from "@/db";
import { MAX_IMAGE_BYTES, validateImage } from "@/lib/media-validation";
import { assertOwner, canUploadToOwner, listOwnerMedia, mediaOwner } from "@/lib/server/media";
import { requestMediaObject } from "@/lib/server/r2-media";

export const dynamic = "force-dynamic";

function sameOrigin(request:NextRequest){
  return request.headers.get("origin")===new URL(request.url).origin
    && (!request.headers.get("sec-fetch-site") || request.headers.get("sec-fetch-site")==="same-origin");
}

export async function GET(request:NextRequest){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  const owner=mediaOwner(request.nextUrl.searchParams.get("owner"));
  const id=Number(request.nextUrl.searchParams.get("id"));
  if(!owner || !await assertOwner(owner,id))return NextResponse.json({error:"Registro não encontrado."},{status:404});
  try{return NextResponse.json({images:await listOwnerMedia(owner,id)},{headers:{"cache-control":"private, no-store"}});}
  catch{return NextResponse.json({error:"Não foi possível listar as imagens."},{status:503});}
}

export async function POST(request:NextRequest){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  if(!sameOrigin(request))return NextResponse.json({error:"Origem inválida."},{status:403});
  if(Number(request.headers.get("content-length"))>MAX_IMAGE_BYTES+16384)return NextResponse.json({error:"A imagem excede 8 MB."},{status:413});
  try{
    const body=await request.formData();
    const owner=mediaOwner(body.get("owner"));
    const id=Number(body.get("id"));
    const file=body.get("file");
    if(!owner || !await canUploadToOwner(owner,id))return NextResponse.json({error:"Este registro não aceita novos anexos."},{status:409});
    if(!(file instanceof File))return NextResponse.json({error:"Escolha um arquivo de imagem."},{status:400});
    if(file.size>MAX_IMAGE_BYTES)return NextResponse.json({error:"Cada imagem deve ter no máximo 8 MB."},{status:413});
    const bytes=await file.arrayBuffer();
    const checked=validateImage(file.name,file.type,new Uint8Array(bytes));
    if("error" in checked)return NextResponse.json({error:checked.error},{status:400});
    const altText=String(body.get("altText")||"").trim().slice(0,500);
    const originalName=file.name.split(/[\\/]/).at(-1)?.replace(/[\x00-\x1f\x7f]/g,"").slice(0,160) || "Imagem";
    const prefix={question:"questions",baseText:"base-texts",candidate:"candidates",importBaseText:"import-base-texts"}[owner];
    const key=`${prefix}/${id}/${crypto.randomUUID()}.${checked.extension}`;
    let response:Response;
    try{response=await requestMediaObject(key,"PUT",bytes,checked.mimeType);}
    catch{
      try{await requestMediaObject(key,"DELETE");}catch{console.error("media_upload_cleanup_failed");}
      return NextResponse.json({error:"O envio não pôde ser confirmado. A remoção preventiva foi solicitada; tente novamente."},{status:502});
    }
    if(!response.ok)return NextResponse.json({error:"O armazenamento não aceitou a imagem. Nada foi vinculado."},{status:502});
    const column={question:"question_id",baseText:"base_text_id",candidate:"candidate_id",importBaseText:"import_base_text_id"}[owner];
    try{
      const db=getD1();
      const result=await db.prepare(`INSERT INTO media_assets (${column},object_key,original_name,mime_type,size_bytes,sort_order,alt_text) VALUES (?,?,?,?,?,COALESCE((SELECT MAX(sort_order)+1 FROM media_assets WHERE ${column}=?),0),?) RETURNING id`).bind(id,key,originalName,checked.mimeType,bytes.byteLength,id,altText).first<{id:number}>();
      if(!result)throw new Error("D1 não confirmou a gravação.");
      return NextResponse.json({imageId:result.id},{status:201});
    }catch{
      let cleaned=false;
      try{const removed=await requestMediaObject(key,"DELETE");cleaned=removed.ok||removed.status===404;}catch{console.error("media_upload_cleanup_failed");}
      return NextResponse.json({error:cleaned
        ?"O vínculo não foi salvo; o arquivo enviado foi removido. Tente novamente."
        :"O vínculo não foi salvo e a remoção do arquivo não foi confirmada. Verifique a auditoria de mídia antes de repetir o envio."},{status:500});
    }
  }catch{return NextResponse.json({error:"Não foi possível enviar a imagem. Verifique o arquivo e tente novamente."},{status:500});}
}
