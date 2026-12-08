import { getD1 } from "@/db";
import { calculateMetrics } from "@/lib/study-metrics";
import { deleteMediaAsset } from "@/lib/server/media";
import type { EntityKind } from "@/lib/entities";

export type Dependency = { label: string; count: number; consequence: string };
/**
 * preservesQuestions: a exclusão só desvincula (= NULL) as questões e candidatas; nenhuma questão é apagada.
 * Fica false para Disciplina, obrigatória em questions.discipline_id (NOT NULL, ON DELETE RESTRICT).
 */
export type DeletionImpact = { name: string; dependencies: Dependency[]; requiresPermanent: boolean; preservesQuestions?: boolean };

const catalogColumns = { board: "board_id", organization: "organization_id", contest: "contest_id", role: "role_id", difficulty: "difficulty_id" } as const;
const idSet = "SELECT value FROM json_each(?)";
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
async function count(sql: string, ...values: Array<number | string>) {
  return Number((await getD1().prepare(sql).bind(...values).first<{ count: number }>())?.count ?? 0);
}
function relation(label: string, amount: number, consequence: string): Dependency {
  return { label, count: amount, consequence };
}

export async function simulationImpact(id: number): Promise<DeletionImpact | null> {
  if (!validId(id)) return null;
  const db = getD1();
  const simulation = await db.prepare("SELECT title FROM simulations WHERE id=?")
    .bind(id).first<{title:string|null}>();
  if (!simulation) return null;
  const [questions, answers, history, retained] = await Promise.all([
    count("SELECT COUNT(*) AS count FROM simulation_questions WHERE simulation_id=?", id),
    count("SELECT COUNT(*) AS count FROM simulation_questions WHERE simulation_id=? AND answered_at IS NOT NULL", id),
    count("SELECT COUNT(*) AS count FROM attempts WHERE simulation_id=? AND session_type='Simulado'", id),
    count("SELECT COUNT(*) AS count FROM attempts WHERE simulation_id=? AND session_type<>'Simulado'", id),
  ]);
  return {
    name: simulation.title || `Simulado #${id}`,
    dependencies: [
      relation("Questões vinculadas", questions, "Os vínculos e as respostas salvas serão removidos; as questões originais permanecerão no Banco."),
      relation("Respostas salvas", answers, "Serão removidas com o simulado."),
      relation("Tentativas do simulado", history, "Serão removidas do Histórico e das estatísticas."),
      relation("Tentativas de outros estudos", retained, "Serão preservadas no Histórico, sem vínculo com este simulado."),
    ].filter((entry) => entry.count > 0),
    requiresPermanent: true,
  };
}

export async function permanentlyDeleteSimulation(id: number) {
  const impact = await simulationImpact(id);
  if (!impact) return false;
  const db = getD1();
  // The applied D1 migration uses NO ACTION for attempts.simulation_id.
  // Delete only attempts belonging to this simulation; preserve any other study attempts.
  await db.batch([
    db.prepare("DELETE FROM attempts WHERE simulation_id=? AND session_type='Simulado'").bind(id),
    db.prepare("UPDATE attempts SET simulation_id=NULL WHERE simulation_id=?").bind(id),
    db.prepare("DELETE FROM simulation_questions WHERE simulation_id=?").bind(id),
    db.prepare("DELETE FROM simulations WHERE id=?").bind(id),
  ]);
  return true;
}

export async function questionImpact(id: number): Promise<DeletionImpact | null> {
  if (!validId(id)) return null;
  const db = getD1();
  const question = await db.prepare("SELECT statement FROM questions WHERE id=?").bind(id).first<{statement:string}>();
  if (!question) return null;
  const [attempts, simulations, marks, audits, media, imports] = await Promise.all([
    count("SELECT COUNT(*) AS count FROM attempts WHERE question_id=?",id),
    count("SELECT COUNT(*) AS count FROM simulation_questions WHERE question_id=?",id),
    count("SELECT COUNT(*) AS count FROM question_review_marks WHERE question_id=?",id),
    count("SELECT COUNT(*) AS count FROM question_transcription_audits WHERE question_id=?",id),
    count("SELECT COUNT(*) AS count FROM media_assets WHERE question_id=? OR candidate_id IN (SELECT id FROM import_candidates WHERE confirmed_question_id=?)",id,id),
    count("SELECT COUNT(*) AS count FROM import_candidates WHERE confirmed_question_id=?",id),
  ]);
  const base=await db.prepare("SELECT base_text_id AS id FROM questions WHERE id=?").bind(id).first<{id:number|null}>();
  const shared=base?.id?await count("SELECT COUNT(*) AS count FROM questions WHERE base_text_id=? AND id<>?",base.id,id):0;
  const dependencies = [
    relation("Tentativas",attempts,"Serão excluídas do Histórico e das estatísticas."),
    relation("Vínculos de simulado",simulations,"A questão será retirada dos simulados; os demais itens permanecem e os resultados serão recalculados."),
    relation("Marcações de revisão",marks,"Serão excluídas."),
    relation("Auditorias de transcrição",audits,"Serão excluídas com a questão."),
    relation("Imagens",media,"As imagens exclusivas serão removidas do armazenamento e do banco."),
    relation("Candidatas de importação",imports,"As candidatas de origem e seus dados exclusivos serão removidos; outras candidatas da importação permanecem."),
    relation("Texto-base vinculado",base?.id?1:0,shared?`Será preservado para outras ${shared} questão(ões).`:"Será removido se nenhuma outra questão ou candidata o utilizar."),
  ].filter((entry)=>entry.count>0);
  return {name:question.statement,dependencies,requiresPermanent:attempts+simulations>0};
}

// All question IDs are server-derived from one fixed table. No SQL or table name is accepted from the browser.
async function questionDeletionStatements(ids: number[]) {
  const unique=[...new Set(ids)];
  if (!unique.length || unique.some((id)=>!validId(id))) throw new Error("Seleção de questões inválida.");
  const db=getD1(), json=JSON.stringify(unique);
  const present=await count(`SELECT COUNT(*) AS count FROM questions WHERE id IN (${idSet})`,json);
  if(present!==unique.length) throw new Error("Uma questão selecionada não existe mais. Atualize a página.");
  const origins=await db.prepare(`SELECT id,import_id AS importId,base_text_candidate_id AS baseCandidateId FROM import_candidates WHERE confirmed_question_id IN (${idSet})`).bind(json).all<{id:number;importId:number;baseCandidateId:number|null}>();
  const candidates=origins.results??[];
  const candidateJson=JSON.stringify(candidates.map((row)=>row.id));
  const importJson=JSON.stringify([...new Set(candidates.map((row)=>row.importId))]);
  const baseCandidates=JSON.stringify([...new Set(candidates.map((row)=>row.baseCandidateId).filter((id):id is number=>id!==null))]);
  const baseRows=await db.prepare(`SELECT DISTINCT base_text_id AS id FROM questions WHERE id IN (${idSet}) AND base_text_id IS NOT NULL`).bind(json).all<{id:number}>();
  const baseJson=JSON.stringify((baseRows.results??[]).map((row)=>row.id));
  const orphanBaseSql=`SELECT id FROM import_base_texts WHERE id IN (${idSet}) AND NOT EXISTS (SELECT 1 FROM import_candidates c WHERE c.base_text_candidate_id=import_base_texts.id AND c.id NOT IN (${idSet}))`;
  const orphanBases=await db.prepare(orphanBaseSql).bind(baseCandidates,candidateJson).all<{id:number}>();
  const orphanBaseJson=JSON.stringify((orphanBases.results??[]).map((row)=>row.id));
  const affected=await db.prepare(`SELECT DISTINCT simulation_id AS id FROM simulation_questions WHERE question_id IN (${idSet})`).bind(json).all<{id:number}>();
  const updates: D1PreparedStatement[]=[];
  for(const {id} of affected.results??[]){
    const rows=await db.prepare(`SELECT question_id AS questionId, result, is_correct AS isCorrect, confidence FROM simulation_questions WHERE simulation_id=? AND question_id NOT IN (${idSet}) ORDER BY position`).bind(id,json).all<{questionId:number;result:string|null;isCorrect:number|null;confidence:string}>();
    const remaining=rows.results??[];
    if(!remaining.length){
      // The applied migration defines attempts.simulation_id with NO ACTION,
      // despite the newer schema declaration. Detach surviving attempts first.
      updates.push(db.prepare("UPDATE attempts SET simulation_id=NULL WHERE simulation_id=?").bind(id));
      updates.push(db.prepare("DELETE FROM simulations WHERE id=?").bind(id));
    }else{
      const metrics=calculateMetrics(remaining.filter((row)=>row.isCorrect!==null).map((row)=>({isCorrect:row.isCorrect,confidence:row.confidence,result:row.result})));
      updates.push(db.prepare(`UPDATE simulations SET total_questions=?,current_position=MIN(current_position,?),correct_count=?,error_count=?,blank_count=?,safe_correct_count=?,doubt_correct_count=?,guess_correct_count=?,gross_percent=?,mastery_percent=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(remaining.length,remaining.length-1,metrics.correct,metrics.errors,metrics.blanks,metrics.safeCorrect,metrics.doubtCorrect,metrics.guessCorrect,metrics.grossPercent,metrics.masteryPercent,id));
    }
  }
  // R2 and D1 cannot share a distributed transaction. A failed media removal stops before the
  // question transaction. A retry safely handles media already removed on a previous attempt.
  // Remove only exclusively owned objects before the atomic D1 deletion. Every removal is
  // idempotent; a failed R2 call leaves the D1 relationships available for a retry.
  const media=await db.prepare(`SELECT id FROM media_assets WHERE question_id IN (${idSet}) OR candidate_id IN (${idSet}) OR import_base_text_id IN (${idSet}) OR (base_text_id IN (${idSet}) AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.base_text_id=media_assets.base_text_id AND q.id NOT IN (${idSet})) AND NOT EXISTS (SELECT 1 FROM import_base_texts b WHERE b.confirmed_base_text_id=media_assets.base_text_id AND b.id NOT IN (${idSet}))) ORDER BY id`).bind(json,candidateJson,orphanBaseJson,baseJson,json,orphanBaseJson).all<{id:number}>();
  for(const row of media.results??[]) await deleteMediaAsset(row.id);
  return [
    db.prepare(`DELETE FROM attempts WHERE question_id IN (${idSet})`).bind(json),
    db.prepare(`DELETE FROM simulation_questions WHERE question_id IN (${idSet})`).bind(json),
    ...updates,
    db.prepare(`DELETE FROM import_candidates WHERE id IN (${idSet}) AND confirmed_question_id IN (${idSet})`).bind(candidateJson,json),
    db.prepare(`DELETE FROM questions WHERE id IN (${idSet})`).bind(json),
    db.prepare(`DELETE FROM import_base_texts WHERE id IN (${idSet}) AND NOT EXISTS (SELECT 1 FROM import_candidates c WHERE c.base_text_candidate_id=import_base_texts.id)`).bind(orphanBaseJson),
    db.prepare(`DELETE FROM base_texts WHERE id IN (${idSet}) AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.base_text_id=base_texts.id) AND NOT EXISTS (SELECT 1 FROM import_base_texts b WHERE b.confirmed_base_text_id=base_texts.id)`).bind(baseJson),
    db.prepare(`DELETE FROM imports WHERE parent_import_id IN (${idSet}) AND NOT EXISTS (SELECT 1 FROM import_candidates c WHERE c.import_id=imports.id) AND NOT EXISTS (SELECT 1 FROM import_base_texts b WHERE b.import_id=imports.id)`).bind(importJson),
    db.prepare(`DELETE FROM imports WHERE id IN (${idSet}) AND NOT EXISTS (SELECT 1 FROM import_candidates c WHERE c.import_id=imports.id) AND NOT EXISTS (SELECT 1 FROM import_base_texts b WHERE b.import_id=imports.id) AND NOT EXISTS (SELECT 1 FROM imports child WHERE child.parent_import_id=imports.id)`).bind(importJson),
  ];
}
export async function permanentlyDeleteQuestions(ids: number[]) {
  const statements=await questionDeletionStatements(ids);
  await getD1().batch(statements);
  return [...new Set(ids)].length;
}

const entityTables = { discipline:"disciplines",topic:"topics",subtopic:"subtopics",board:"catalog_entities",organization:"catalog_entities",contest:"catalog_entities",role:"catalog_entities",difficulty:"catalog_entities" } as const;
function entityScope(kind:EntityKind){
  if(kind==="discipline") return { column:"discipline_id", table:"disciplines",
    question:"EXISTS (SELECT 1 FROM disciplines d WHERE d.id=? AND (questions.discipline_id=d.id OR questions.topic_id IN (SELECT id FROM topics WHERE discipline_id=d.id) OR questions.subtopic_id IN (SELECT s.id FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE t.discipline_id=d.id)))",
    candidate:"EXISTS (SELECT 1 FROM disciplines d WHERE d.id=? AND (import_candidates.discipline_id=d.id OR import_candidates.topic_id IN (SELECT id FROM topics WHERE discipline_id=d.id) OR import_candidates.subtopic_id IN (SELECT s.id FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE t.discipline_id=d.id)))" };
  if(kind==="topic") return {column:"topic_id",table:"topics",question:"EXISTS (SELECT 1 FROM topics t WHERE t.id=? AND (questions.topic_id=t.id OR questions.subtopic_id IN (SELECT id FROM subtopics WHERE topic_id=t.id)))",candidate:"EXISTS (SELECT 1 FROM topics t WHERE t.id=? AND (import_candidates.topic_id=t.id OR import_candidates.subtopic_id IN (SELECT id FROM subtopics WHERE topic_id=t.id)))"};
  if(kind==="subtopic") return {column:"subtopic_id",table:"subtopics",question:"subtopic_id=?",candidate:"subtopic_id=?"};
  return {column:catalogColumns[kind],table:"catalog_entities",question:`${catalogColumns[kind]}=?`,candidate:`${catalogColumns[kind]}=?`};
}
const optionalEntityLabels = { topic:"assunto", subtopic:"subassunto", board:"banca", organization:"órgão", contest:"concurso", role:"cargo", difficulty:"dificuldade" } as const;
const catalogLegacyColumns = { board:"board", organization:"organization", contest:"contest", role:"role", difficulty:"difficulty" } as const;
const logScope = "(CASE WHEN json_valid(metadata) THEN json_extract(metadata,'$.kind') END)=? AND (CASE WHEN json_valid(metadata) THEN json_extract(metadata,'$.id') END)";
const candidateBackToReview = "classification_review_required=1,review_state=CASE WHEN review_state='Importada' THEN review_state ELSE 'Pendente' END,updated_at=CURRENT_TIMESTAMP";

export async function entityImpact(kind:EntityKind,id:number):Promise<DeletionImpact|null>{
  if(!validId(id))return null;
  const db=getD1(), scope=entityScope(kind);
  const row=await db.prepare(`SELECT name FROM ${scope.table} WHERE id=?${scope.table==="catalog_entities"?" AND kind=?":""}`).bind(...(scope.table==="catalog_entities"?[id,kind]:[id])).first<{name:string}>();
  if(!row)return null;
  const [questions,candidates,children,internal]=await Promise.all([
    count(`SELECT COUNT(*) AS count FROM questions WHERE ${scope.question}`,id),
    count(`SELECT COUNT(*) AS count FROM import_candidates WHERE ${scope.candidate}`,id),
    kind==="discipline"?count("SELECT COUNT(*) AS count FROM topics WHERE discipline_id=?",id):kind==="topic"?count("SELECT COUNT(*) AS count FROM subtopics WHERE topic_id=?",id):Promise.resolve(0),
    count(`SELECT COUNT(*) AS count FROM technical_logs WHERE ${logScope}=?`,kind,id),
  ]);
  const candidateRelation=relation("Candidatas de importação",candidates,"Serão mantidas na importação e voltarão à revisão, sem o vínculo excluído.");
  const logRelation=relation("Registros técnicos",internal,"Serão removidos automaticamente.");
  if(kind!=="discipline"){
    const label=optionalEntityLabels[kind];
    const questionConsequence=kind==="topic"
      ?"Ficarão sem este assunto (e sem subassunto, quando for deste assunto) e serão marcadas para revisão de classificação. Nenhuma questão será apagada."
      :kind==="subtopic"
        ?"Ficarão sem este subassunto (a disciplina e o assunto são mantidos) e serão marcadas para revisão de classificação. Nenhuma questão será apagada."
        :kind==="difficulty"
          ?"Ficarão sem dificuldade cadastrada; o texto exibido volta ao padrão “Média”. Nenhuma questão será apagada."
          :`Ficarão sem ${label}. Nenhuma questão será apagada.`;
    const dependencies=[
      relation("Questões",questions,questionConsequence),
      relation("Subassuntos",children,"Serão excluídos junto com o assunto; questões e candidatas vinculadas a eles ficarão sem subassunto."),
      candidateRelation,
      logRelation,
    ].filter((entry)=>entry.count>0);
    return {name:row.name,dependencies,requiresPermanent:false,preservesQuestions:true};
  }
  const [subtopics,attempts,simulations,media]=await Promise.all([
    count("SELECT COUNT(*) AS count FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE t.discipline_id=?",id),
    count(`SELECT COUNT(*) AS count FROM attempts WHERE question_id IN (SELECT id FROM questions WHERE ${scope.question})`,id),
    count(`SELECT COUNT(*) AS count FROM simulation_questions WHERE question_id IN (SELECT id FROM questions WHERE ${scope.question})`,id),
    count(`SELECT COUNT(*) AS count FROM media_assets WHERE question_id IN (SELECT id FROM questions WHERE ${scope.question})`,id),
  ]);
  const dependencies=[
    relation("Questões",questions,"A disciplina é obrigatória nas questões: elas serão excluídas permanentemente com suas tentativas, vínculos de simulado, auditorias e imagens. Para preservá-las, mescle esta disciplina com outra antes de excluir."),
    relation("Tentativas",attempts,"Serão removidas do Histórico e das estatísticas."),
    relation("Vínculos de simulado",simulations,"Esses itens sairão dos simulados, que serão recalculados; os outros itens permanecem."),
    relation("Imagens de questões",media,"Serão removidas do R2 e do D1."),
    relation("Assuntos",children,"Serão removidos com esta disciplina."),
    relation("Subassuntos",subtopics,"Serão removidos com os assuntos desta disciplina."),
    candidateRelation,
    logRelation,
  ].filter((entry)=>entry.count>0);
  return {name:row.name,dependencies,requiresPermanent:questions+candidates+children>0,preservesQuestions:false};
}

/**
 * Exclui um cadastro. Disciplina segue o fluxo permanente (as questões não podem ficar sem disciplina).
 * As demais categorias são opcionais nas questões: um único batch atômico do D1 desvincula questões e
 * candidatas (= NULL, incluindo o texto legado correspondente) e exclui o cadastro; nenhuma questão é apagada.
 */
export async function deleteEntity(kind:EntityKind,id:number,permanent:boolean){
  const impact=await entityImpact(kind,id);
  if(!impact)throw new Error("Entidade não encontrada.");
  if(impact.requiresPermanent&&!permanent)return {impact,blocked:true,unlinkedQuestions:0};
  const db=getD1(), scope=entityScope(kind);
  const logs=db.prepare(`DELETE FROM technical_logs WHERE ${logScope}=?`).bind(kind,id);
  if(kind!=="discipline"){
    const statements:D1PreparedStatement[]=[];
    if(kind==="topic"){
      const children="SELECT id FROM subtopics WHERE topic_id=?";
      statements.push(db.prepare(`UPDATE questions SET topic_id=CASE WHEN topic_id=? THEN NULL ELSE topic_id END,subtopic_id=CASE WHEN subtopic_id IN (${children}) THEN NULL ELSE subtopic_id END,subtopic=CASE WHEN subtopic_id IN (${children}) THEN NULL ELSE subtopic END,classification_review_required=1,updated_at=CURRENT_TIMESTAMP WHERE topic_id=? OR subtopic_id IN (${children})`).bind(id,id,id,id,id));
      statements.push(db.prepare(`UPDATE import_candidates SET topic_id=NULL,subtopic_id=NULL,${candidateBackToReview} WHERE topic_id=? OR subtopic_id IN (${children})`).bind(id,id));
      statements.push(db.prepare(`DELETE FROM technical_logs WHERE ${logScope} IN (${children})`).bind("subtopic",id));
      statements.push(db.prepare("DELETE FROM subtopics WHERE topic_id=?").bind(id));
    }else if(kind==="subtopic"){
      statements.push(db.prepare("UPDATE questions SET subtopic_id=NULL,subtopic=NULL,classification_review_required=1,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id=?").bind(id));
      statements.push(db.prepare(`UPDATE import_candidates SET subtopic_id=NULL,${candidateBackToReview} WHERE subtopic_id=?`).bind(id));
    }else{
      // questions.difficulty é NOT NULL DEFAULT 'Média': mesmo padrão usado ao salvar uma questão sem dificuldade cadastrada.
      const legacy=catalogLegacyColumns[kind], cleared=kind==="difficulty"?"'Média'":"NULL";
      statements.push(db.prepare(`UPDATE questions SET ${scope.column}=NULL,${legacy}=${cleared},updated_at=CURRENT_TIMESTAMP WHERE ${scope.column}=?`).bind(id));
      statements.push(db.prepare(`UPDATE import_candidates SET ${scope.column}=NULL,${candidateBackToReview} WHERE ${scope.column}=?`).bind(id));
    }
    statements.push(logs);
    statements.push(db.prepare(`DELETE FROM ${entityTables[kind]} WHERE id=?${scope.table==="catalog_entities"?" AND kind=?":""}`).bind(...(scope.table==="catalog_entities"?[id,kind]:[id])));
    const results=await db.batch(statements);
    return {impact,blocked:false,unlinkedQuestions:Number(results[0]?.meta?.changes??0)};
  }
  const affected=await db.prepare(`SELECT id FROM questions WHERE ${scope.question}`).bind(id).all<{id:number}>();
  const questionIds=(affected.results??[]).map((row)=>row.id);
  // One D1 batch protects every foreign key. R2 objects are removed first with retryable states.
  // For disciplines with questions, reuse the same controlled question deletion service.
  const questionStatements=questionIds.length?await questionDeletionStatements(questionIds):[];
  const updates:D1PreparedStatement[]=[
    db.prepare(`UPDATE import_candidates SET discipline_id=NULL,topic_id=NULL,subtopic_id=NULL,${candidateBackToReview} WHERE discipline_id=? OR topic_id IN (SELECT id FROM topics WHERE discipline_id=?) OR subtopic_id IN (SELECT s.id FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE t.discipline_id=?)`).bind(id,id,id),
    db.prepare(`DELETE FROM technical_logs WHERE ${logScope} IN (SELECT s.id FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE t.discipline_id=?)`).bind("subtopic",id),
    db.prepare(`DELETE FROM technical_logs WHERE ${logScope} IN (SELECT id FROM topics WHERE discipline_id=?)`).bind("topic",id),
    logs,
    db.prepare("DELETE FROM subtopics WHERE topic_id IN (SELECT id FROM topics WHERE discipline_id=?)").bind(id),
    db.prepare("DELETE FROM topics WHERE discipline_id=?").bind(id),
    db.prepare("DELETE FROM disciplines WHERE id=?").bind(id),
  ];
  await db.batch([...questionStatements,...updates]);
  return {impact,blocked:false,unlinkedQuestions:0};
}
