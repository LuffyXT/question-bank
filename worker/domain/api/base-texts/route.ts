import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { listOwnerMedia, removeOwnerMedia } from "@/lib/server/media";

export const dynamic="force-dynamic";
export async function GET(request:NextRequest){
  try{
    const db=getD1();
    const detail=Number(request.nextUrl.searchParams.get("id"));
    if(request.nextUrl.searchParams.has("id")){
      if(!Number.isSafeInteger(detail)||detail<1)return NextResponse.json({error:"Texto-base inválido."},{status:400});
      const baseText=await db.prepare("SELECT bt.id,bt.title,bt.content,(SELECT COUNT(*) FROM questions q WHERE q.base_text_id=bt.id) AS questionCount FROM base_texts bt WHERE bt.id=?").bind(detail).first();
      if(!baseText)return NextResponse.json({error:"Texto-base não encontrado."},{status:404});
      return NextResponse.json({baseText:{...baseText,images:await listOwnerMedia("baseText",detail)}});
    }
    if(request.nextUrl.searchParams.get("summary")==="1"){
      const page=Math.max(1,Math.floor(Number(request.nextUrl.searchParams.get("page"))||1));
      if(!Number.isSafeInteger(page))return NextResponse.json({error:"Página inválida."},{status:400});
      const total=Number((await db.prepare("SELECT COUNT(*) AS count FROM base_texts").first<{count:number}>())?.count??0);
      const rows=await db.prepare("SELECT bt.id,bt.title,(SELECT COUNT(*) FROM questions q WHERE q.base_text_id=bt.id) AS questionCount,(SELECT COUNT(*) FROM media_assets m WHERE m.base_text_id=bt.id AND m.state='active') AS imageCount FROM base_texts bt ORDER BY bt.created_at DESC,bt.id DESC LIMIT 50 OFFSET ?").bind((page-1)*50).all();
      return NextResponse.json({baseTexts:rows.results??[],total,page});
    }
    const rows=await db.prepare(`SELECT bt.id,bt.title,bt.content,(SELECT COUNT(*) FROM questions q WHERE q.base_text_id=bt.id) AS questionCount FROM base_texts bt ORDER BY bt.created_at DESC,bt.id DESC LIMIT 500`).all();return NextResponse.json({baseTexts:rows.results??[]});
  }
  catch(error){console.error("base_texts_load_failed",error);return NextResponse.json({error:"Não foi possível carregar os textos-base."},{status:503});}
}

export async function PATCH(request:NextRequest){
  try{
    const body=await request.json().catch(()=>null) as {id?:unknown;title?:unknown;content?:unknown}|null;
    const id=body?.id;
    if(typeof id!=="number"||!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:"Texto-base inválido."},{status:400});
    const hasTitle=Object.prototype.hasOwnProperty.call(body,"title");
    const hasContent=Object.prototype.hasOwnProperty.call(body,"content");
    if(!hasTitle&&!hasContent)return NextResponse.json({error:"Informe o título ou o conteúdo do texto-base."},{status:400});
    const title=typeof body?.title==="string"?body.title.trim():"";
    const content=body?.content;
    if(hasTitle&&!title)return NextResponse.json({error:"Informe o título do texto-base."},{status:400});
    if(hasContent&&(typeof content!=="string"||!content.trim()))return NextResponse.json({error:"Informe o conteúdo do texto-base como texto."},{status:400});
    if(hasContent&&typeof content==="string"&&content.length>200_000)return NextResponse.json({error:"O conteúdo do texto-base excede 200.000 caracteres."},{status:413});
    const db=getD1();
    const assignments=[...(hasTitle?["title=?"]:[]),...(hasContent?["content=?"]:[])];
    const values=[...(hasTitle?[title]:[]),...(hasContent?[content]:[]),id];
    const result=await db.prepare(`UPDATE base_texts SET ${assignments.join(",")} WHERE id=?`).bind(...values).run();
    if(!result.meta?.changes)return NextResponse.json({error:"Texto-base não encontrado."},{status:404});
    return NextResponse.json({ok:true,id,...(hasTitle?{title}:{}),...(hasContent?{content}:{})});
  }catch(error){console.error("base_text_update_failed",error);return NextResponse.json({error:"Não foi possível salvar o texto-base."},{status:503});}
}

/**
 * Exclui um texto-base definitivo. As questões e as importações temporárias vinculadas
 * são desvinculadas (base_text_id/confirmed_base_text_id = NULL), nunca apagadas.
 * As imagens pertencem ao próprio texto-base (media_assets.base_text_id é ON DELETE RESTRICT
 * e o CHECK media_one_owner impede deixá-las sem dono), então são removidas do R2 e do D1
 * antes do batch atômico que desvincula e exclui o registro.
 */
export async function DELETE(request:NextRequest){
  const id=Number(request.nextUrl.searchParams.get("id"));
  if(!request.nextUrl.searchParams.has("id")||!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:"Texto-base inválido."},{status:400});
  const db=getD1();
  let found:{id:number;imageCount:number}|null;
  try{
    found=await db.prepare("SELECT bt.id,(SELECT COUNT(*) FROM media_assets m WHERE m.base_text_id=bt.id) AS imageCount FROM base_texts bt WHERE bt.id=?").bind(id).first<{id:number;imageCount:number}>();
  }catch(error){console.error("base_text_delete_failed",error);return NextResponse.json({error:"Não foi possível excluir o texto-base."},{status:503});}
  if(!found)return NextResponse.json({error:"Texto-base não encontrado."},{status:404});
  const removedImages=Number(found.imageCount)||0;
  if(removedImages){
    try{await removeOwnerMedia("baseText",id);}
    catch(error){console.error("base_text_delete_media_failed",error);return NextResponse.json({error:"As imagens do texto-base não foram removidas, então ele não foi excluído nem desvinculado. Alguma imagem pode já ter sido removida; tente novamente."},{status:503});}
  }
  try{
    const [questions,importBaseTexts,deleted]=await db.batch([
      db.prepare("UPDATE questions SET base_text_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE base_text_id=?").bind(id),
      db.prepare("UPDATE import_base_texts SET confirmed_base_text_id=NULL WHERE confirmed_base_text_id=?").bind(id),
      db.prepare("DELETE FROM base_texts WHERE id=?").bind(id),
    ]);
    if(!deleted.meta?.changes)return NextResponse.json({error:"Texto-base não encontrado."},{status:404});
    const unlinkedQuestions=Number(questions.meta?.changes??0),unlinkedImportBaseTexts=Number(importBaseTexts.meta?.changes??0);
    return NextResponse.json({ok:true,id,unlinkedQuestions,unlinkedImportBaseTexts,removedImages,message:unlinkedQuestions?`Texto-base excluído; ${unlinkedQuestions} questão(ões) ficaram sem texto-base.`:"Texto-base excluído."});
  }catch(error){
    // O batch do D1 é atômico: em falha (ex.: imagem anexada durante a exclusão), nada foi desvinculado.
    console.error("base_text_delete_failed",error);
    return NextResponse.json({error:"Não foi possível excluir o texto-base. Nenhuma questão foi desvinculada; tente novamente."},{status:503});
  }
}
