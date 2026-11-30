import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";

export const dynamic="force-dynamic";
export async function GET(request:NextRequest){
  try{
    const db=getD1();
    const detail=Number(request.nextUrl.searchParams.get("id"));
    if(request.nextUrl.searchParams.has("id")){
      if(!Number.isSafeInteger(detail)||detail<1)return NextResponse.json({error:"Texto-base inválido."},{status:400});
      const baseText=await db.prepare("SELECT bt.id,bt.title,bt.content,(SELECT COUNT(*) FROM questions q WHERE q.base_text_id=bt.id) AS questionCount FROM base_texts bt WHERE bt.id=?").bind(detail).first();
      return baseText?NextResponse.json({baseText}):NextResponse.json({error:"Texto-base não encontrado."},{status:404});
    }
    if(request.nextUrl.searchParams.get("summary")==="1"){
      const page=Math.max(1,Math.floor(Number(request.nextUrl.searchParams.get("page"))||1));
      if(!Number.isSafeInteger(page))return NextResponse.json({error:"Página inválida."},{status:400});
      const total=Number((await db.prepare("SELECT COUNT(*) AS count FROM base_texts").first<{count:number}>())?.count??0);
      const rows=await db.prepare("SELECT bt.id,bt.title,(SELECT COUNT(*) FROM questions q WHERE q.base_text_id=bt.id) AS questionCount FROM base_texts bt ORDER BY bt.created_at DESC,bt.id DESC LIMIT 50 OFFSET ?").bind((page-1)*50).all();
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
