import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/session-user";
import { getD1 } from "@/db";
import { mediaOwner } from "@/lib/server/media";

const columns={question:"question_id",baseText:"base_text_id",candidate:"candidate_id",importBaseText:"import_base_text_id"};
export async function POST(request:NextRequest){
  if(!await getSessionUser())return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origem inválida."},{status:403});
  try{
    const body=await request.json() as {owner?:unknown;id?:unknown;ids?:unknown};
    const owner=mediaOwner(body.owner),id=Number(body.id),ids=body.ids;
    if(!owner||!Number.isSafeInteger(id)||id<1||!Array.isArray(ids)||ids.length>100||!ids.length||ids.some((item)=>!Number.isSafeInteger(item)||item<1)||new Set(ids).size!==ids.length)return NextResponse.json({error:"Seleção de imagens inválida."},{status:400});
    const column=columns[owner],db=getD1();
    const found=await db.prepare(`SELECT COUNT(*) AS count FROM media_assets WHERE ${column}=? AND state='active'`).bind(id).first<{count:number}>();
    if(Number(found?.count)!==ids.length)return NextResponse.json({error:"A lista de imagens mudou. Atualize antes de ordenar."},{status:409});
    const owned=await db.prepare(`SELECT COUNT(*) AS count FROM media_assets WHERE ${column}=? AND id IN (SELECT value FROM json_each(?)) AND state='active'`).bind(id,JSON.stringify(ids)).first<{count:number}>();
    if(Number(owned?.count)!==ids.length)return NextResponse.json({error:"A seleção contém imagens de outro registro."},{status:403});
    await db.batch(ids.map((imageId,index)=>db.prepare("UPDATE media_assets SET sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(index,imageId)));
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:"A ordem não foi alterada."},{status:500});}
}
