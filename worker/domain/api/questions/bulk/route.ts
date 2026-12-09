import { NextRequest, NextResponse } from "next/server";
import { QUESTION_STATUSES, isOneOf } from "@/lib/canonical-values";
import { getD1 } from "@/db";
import { permanentlyDeleteQuestions } from "@/lib/server/deletion";
import { answerKeyRegradeForChanges, effectiveAnswerKey } from "@/lib/server/answer-regrade";

export const dynamic = "force-dynamic";

export async function PATCH(request:NextRequest){
  try{
    const body=await request.json() as {ids?:unknown;action?:unknown;value?:unknown};
    if(!Array.isArray(body.ids)||body.ids.some((id:unknown)=>!Number.isSafeInteger(id)||Number(id)<1))
      return NextResponse.json({error:"Seleção de questões inválida."},{status:400});
    const ids=[...new Set(body.ids as number[])];
    if(!ids.length) return NextResponse.json({error:"Selecione pelo menos uma questão."},{status:400});
    if(ids.length>500) return NextResponse.json({error:"Selecione no máximo 500 questões por operação. Nenhuma questão foi alterada."},{status:400});
    const placeholders="SELECT value FROM json_each(?)"; const idBindings=[JSON.stringify(ids)]; const db=getD1(); const action=String(body.action||"");
    if(action==="delete"){
      // The individual deletion service owns media removal and simulation/history integrity.
      // Batch deletion deliberately excludes records requiring permanent, historical deletion.
      const rows=await db.prepare(`SELECT q.id,
        EXISTS(SELECT 1 FROM attempts a WHERE a.question_id=q.id) AS attempts,
        EXISTS(SELECT 1 FROM simulation_questions s WHERE s.question_id=q.id) AS simulations
        FROM questions q WHERE q.id IN (${placeholders})`).bind(...idBindings).all<{id:number;attempts:number;simulations:number}>();
      const byId=new Map((rows.results??[]).map((row)=>[Number(row.id),row]));
      const results=ids.map((id)=>{
        const row=byId.get(id);
        return {id,ok:Boolean(row&&!row.attempts&&!row.simulations),reason:!row?"Questão não encontrada.":row.attempts||row.simulations?"Possui histórico ou vínculo de simulado; use a exclusão individual para avaliar o impacto.":undefined};
      });
      const permitted=results.filter((result)=>result.ok).map((result)=>result.id);
      if(permitted.length){
        try { await permanentlyDeleteQuestions(permitted); }
        catch(error){ console.error("questions_bulk_delete_failed",error);return NextResponse.json({error:"A exclusão não foi concluída. Recarregue a lista para verificar o estado antes de tentar novamente.",results:results.map((result)=>result.ok?{...result,ok:false,reason:"Confira o estado da questão antes de tentar novamente."}:result)},{status:503}); }
      }
      return NextResponse.json({ok:true,affected:permitted.length,results});
    }
    const found=await db.prepare(`SELECT COUNT(*) AS count FROM questions WHERE id IN (${placeholders})`).bind(...idBindings).first<{count:number}>();
    if(Number(found?.count)!==ids.length) return NextResponse.json({error:"Uma questão selecionada não está mais disponível. Atualize a seleção; nada foi alterado."},{status:409});
    if(action==="status" && !isOneOf(QUESTION_STATUSES, String(body.value))) return NextResponse.json({error:"Status inválido."},{status:400});
    if(action==="mark-review"||action==="unmark-review"){
      if(action==="mark-review") await db.batch(ids.map((id)=>db.prepare("INSERT OR IGNORE INTO question_review_marks (question_id,updated_at) VALUES (?,CURRENT_TIMESTAMP)").bind(id)));
      else await db.prepare(`DELETE FROM question_review_marks WHERE question_id IN (${placeholders})`).bind(...idBindings).run();
    } else if(action==="status"){
      // Annulling (or un-annulling) changes the effective answer key: history is regraded in the same
      // batch, as in the individual edit. The stored key is kept, so un-annulling restores the grading.
      const status=String(body.value);
      const current=await db.prepare(`SELECT id,status,answer_key AS answerKey FROM questions WHERE id IN (${placeholders})`).bind(...idBindings).all<{id:number;status:string;answerKey:string|null}>();
      const changes=(current.results??[])
        .filter((row)=>effectiveAnswerKey(row.status,row.answerKey)!==effectiveAnswerKey(status,row.answerKey))
        .map((row)=>({questionId:Number(row.id),answerKey:effectiveAnswerKey(status,row.answerKey)}));
      const regrade=await answerKeyRegradeForChanges(changes);
      await db.batch([
        db.prepare(`UPDATE questions SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id IN (${placeholders})`).bind(status,...idBindings),
        ...regrade.statements,
      ]);
      return NextResponse.json({ok:true,affected:ids.length,regradedQuestions:changes.length,recalculatedAttempts:regrade.attempts,recalculatedSimulations:regrade.simulations});
    }
    else if(action==="discipline"){
      const discipline=await db.prepare("SELECT id FROM disciplines WHERE id=? AND active=1").bind(Number(body.value)).first<{id:number}>();
      if(!discipline)return NextResponse.json({error:"Disciplina não encontrada ou inativa."},{status:400});
      await db.prepare(`UPDATE questions SET discipline_id=?,topic_id=NULL,subtopic_id=NULL,subtopic=NULL,updated_at=CURRENT_TIMESTAMP WHERE id IN (${placeholders})`).bind(discipline.id,...idBindings).run();
    }
    else if(action==="topic") {
      const topic=await db.prepare("SELECT id,discipline_id FROM topics WHERE id=? AND active=1").bind(Number(body.value)).first<{id:number;discipline_id:number}>();
      if(!topic) return NextResponse.json({error:"Assunto não encontrado ou inativo."},{status:400});
      await db.prepare(`UPDATE questions SET discipline_id=?,topic_id=?,subtopic_id=NULL,subtopic=NULL,updated_at=CURRENT_TIMESTAMP WHERE id IN (${placeholders})`).bind(topic.discipline_id,topic.id,...idBindings).run();
    } else if(action==="subtopic") {
      const subtopic=await db.prepare("SELECT s.id,s.name,s.topic_id,t.discipline_id FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE s.id=? AND s.active=1 AND t.active=1").bind(Number(body.value)).first<{id:number;name:string;topic_id:number;discipline_id:number}>();
      if(!subtopic) return NextResponse.json({error:"Subassunto não encontrado ou inativo."},{status:400});
      await db.prepare(`UPDATE questions SET discipline_id=?,topic_id=?,subtopic_id=?,subtopic=?,updated_at=CURRENT_TIMESTAMP WHERE id IN (${placeholders})`).bind(subtopic.discipline_id,subtopic.topic_id,subtopic.id,subtopic.name,...idBindings).run();
    }
    else return NextResponse.json({error:"Ação em lote inválida."},{status:400});
    return NextResponse.json({ok:true,affected:ids.length});
  }catch(error){console.error("questions_bulk_failed",error);return NextResponse.json({error:"A ação em lote não foi concluída; nenhuma questão fora da seleção foi alterada."},{status:500});}
}
