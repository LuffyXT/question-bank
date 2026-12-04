import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/session-user";
import { getD1 } from "@/db";
import { deleteMediaAsset } from "@/lib/server/media";
import { requestMediaObject } from "@/lib/server/r2-media";

export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};

function sameOrigin(request:NextRequest){return request.headers.get("origin")===new URL(request.url).origin && (!request.headers.get("sec-fetch-site")||request.headers.get("sec-fetch-site")==="same-origin");}

export async function GET(_:NextRequest,context:Context){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  const {id:raw}=await context.params;const id=Number(raw);
  if(!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:"Imagem não encontrada."},{status:404});
  const asset=await getD1().prepare("SELECT object_key AS objectKey,mime_type AS mimeType,size_bytes AS sizeBytes FROM media_assets WHERE id=? AND state='active'").bind(id).first<{objectKey:string;mimeType:string;sizeBytes:number}>();
  if(!asset)return NextResponse.json({error:"Imagem não encontrada."},{status:404});
  try{
    const object=await requestMediaObject(asset.objectKey,"GET");
    if(!object.ok||!object.body)return NextResponse.json({error:"Imagem indisponível no armazenamento."},{status:object.status===404?404:502});
    const headers=new Headers({"content-type":asset.mimeType,"content-length":String(asset.sizeBytes),"cache-control":"private, max-age=86400, immutable","x-content-type-options":"nosniff"});
    const etag=object.headers.get("etag");if(etag)headers.set("etag",etag);
    return new Response(object.body,{status:200,headers});
  }catch{return NextResponse.json({error:"Não foi possível carregar a imagem."},{status:503});}
}

export async function PATCH(request:NextRequest,context:Context){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  if(!sameOrigin(request))return NextResponse.json({error:"Origem inválida."},{status:403});
  const {id:raw}=await context.params;const id=Number(raw);
  try{
    const body=await request.json() as {altText?:unknown;sortOrder?:unknown};
    const altText=typeof body.altText==="string"?body.altText.trim().slice(0,500):null;
    const sortOrder=Number(body.sortOrder);
    if(altText===null && (!Number.isSafeInteger(sortOrder)||sortOrder<0))return NextResponse.json({error:"Informe descrição ou posição válida."},{status:400});
    const db=getD1();
    const record=await db.prepare("SELECT id FROM media_assets WHERE id=? AND state='active'").bind(id).first();
    if(!record)return NextResponse.json({error:"Imagem não encontrada."},{status:404});
    await db.prepare("UPDATE media_assets SET alt_text=COALESCE(?,alt_text),sort_order=COALESCE(?,sort_order),updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(altText,Number.isSafeInteger(sortOrder)&&sortOrder>=0?sortOrder:null,id).run();
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:"Não foi possível atualizar a imagem."},{status:500});}
}

export async function DELETE(request:NextRequest,context:Context){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  if(!sameOrigin(request))return NextResponse.json({error:"Origem inválida."},{status:403});
  const {id:raw}=await context.params;const id=Number(raw);
  if(!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:"Imagem não encontrada."},{status:404});
  try{
    if(!await deleteMediaAsset(id))return NextResponse.json({error:"Imagem não encontrada."},{status:404});
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:"A remoção da imagem falhou. Tente novamente; o conteúdo de estudo foi mantido."},{status:503});}
}
