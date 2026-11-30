import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getD1 } from "@/db";
import { PATCH as saveCandidate } from "@/worker/domain/api/import-candidates/[id]/route";
import { refreshImportStatus } from "@/lib/server/imports";
import { IMPORT_BATCH_SIZE } from "@/lib/import-batch";

export const dynamic = "force-dynamic";
type Context={params:Promise<{id:string}>};

export async function PATCH(request: NextRequest, context: Context) {
  const importId=Number((await context.params).id);
  const body=await request.json().catch(()=>null) as {candidates?:Array<{id:number;draft:Record<string,unknown>}>}|null;
  const items=body?.candidates;
  if(!Number.isSafeInteger(importId)||importId<1||!Array.isArray(items)||!items.length||items.length>IMPORT_BATCH_SIZE||
    items.some((item)=>!Number.isSafeInteger(item?.id)||item.id<1||!item.draft||typeof item.draft!=="object")||
    new Set(items.map((item)=>item.id)).size!==items.length)
    return NextResponse.json({error:`Selecione de 1 a ${IMPORT_BATCH_SIZE} candidatas válidas, sem repetição por requisição.`},{status:400});
  const rows=await getD1().prepare("SELECT id FROM import_candidates WHERE import_id=? AND id IN (SELECT value FROM json_each(?))")
    .bind(importId,JSON.stringify(items.map((item)=>item.id))).all<{id:number}>();
  const owned=new Set((rows.results??[]).map((row)=>Number(row.id)));
  const results: Array<{id:number;ok:boolean;state?:string;reason?:string}> = [];
  let changed=false;
  const requestId=request.headers.get("x-banco-request-id")||"unknown";
  for(const item of items){
    if(!owned.has(item.id)){results.push({id:item.id,ok:false,reason:"Candidata não pertence a esta importação."});continue;}
    try{
      // Call the same validation and persistence path as the individual review, without N HTTP requests.
      const inner=new Request(new URL(`/api/import-candidates/${item.id}`,request.url),{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({...item.draft,action:"review"})}) as NextRequest;
      const response=await saveCandidate(inner,{params:Promise.resolve({id:String(item.id)})},{refreshStatus:false});
      const payload=await response.json() as {error?:string;state?:string};
      results.push(response.ok?{id:item.id,ok:true,state:payload.state}:{id:item.id,ok:false,reason:payload.error||"Revisão não salva."});
      changed ||= response.ok;
    }catch(error){console.error("candidate_batch_review_failed",{requestId,candidateId:item.id,error});results.push({id:item.id,ok:false,reason:"Falha interna ao salvar a revisão; confira esta candidata."});}
  }
  if(changed)await refreshImportStatus(importId);
  return NextResponse.json({ok:true,saved:results.filter((item)=>item.ok).length,results});
}
