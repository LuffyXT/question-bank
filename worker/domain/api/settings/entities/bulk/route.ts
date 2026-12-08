import { NextRequest, NextResponse } from "next/server";
import { deleteEntity } from "@/lib/server/deletion";
import { validKind } from "../route";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as {kind?:unknown;ids?:unknown}|null;
  if (!validKind(body?.kind)) return NextResponse.json({error:"Categoria inválida."},{status:400});
  if (!Array.isArray(body?.ids) || !body.ids.length || body.ids.length > 100 ||
      body.ids.some((id)=>!Number.isSafeInteger(id)||id<1) || new Set(body.ids).size!==body.ids.length) {
    return NextResponse.json({error:"Selecione de 1 a 100 cadastros válidos, sem repetição."},{status:400});
  }
  const results: Array<{id:number;ok:boolean;reason?:string;unlinkedQuestions?:number}> = [];
  for (const id of body.ids as number[]) {
    try {
      // Reuse individual deletion checks. Batch never opts into permanent cascading: a discipline in use
      // stays blocked; optional entities are unlinked (= NULL) from questions and candidates, never deleting them.
      const result=await deleteEntity(body.kind,id,false);
      results.push(result.blocked
        ? {id,ok:false,reason:"Disciplina em uso por questões, candidatas ou assuntos. Mescle-a com outra ou use a exclusão individual."}
        : {id,ok:true,unlinkedQuestions:result.unlinkedQuestions});
    } catch (error) {
      console.error("entity_bulk_delete_failed",error);
      results.push({id,ok:false,reason:"Não foi possível excluir. Atualize a lista e confira os vínculos."});
    }
  }
  return NextResponse.json({ok:true,affected:results.filter((result)=>result.ok).length,unlinkedQuestions:results.reduce((total,result)=>total+(result.unlinkedQuestions??0),0),results});
}
