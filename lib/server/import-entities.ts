import { getD1 } from "@/db";
import { cleanEntityName, normalizeEntityName } from "@/lib/entities";

/** Resolve the edited names again; an old ID must never override a new name. */
export async function resolveImportEntities(body: Record<string, unknown>, current: Record<string, unknown>) {
  const db = getD1();
  const missing: Array<{kind:string;value:string;normalized:string}> = [];
  const values: Record<string, string | number | null> = {};
  let error: string | null = null;
  const oldMissing = JSON.parse(String(current.missing_entities_json || "[]")) as Array<{kind:string;value:string}>;
  const disciplineId = Number(body.disciplineId || 0) || null;
  values.disciplineId = disciplineId;
  if (disciplineId) {
    const discipline = await db.prepare("SELECT active FROM disciplines WHERE id=?").bind(disciplineId).first<{active:number}>();
    if (!discipline?.active) error = "Selecione uma disciplina ativa.";
  } else {
    const value = oldMissing.find((entry)=>entry.kind === "discipline")?.value;
    if (value) missing.push({kind:"discipline",value,normalized:normalizeEntityName(value)});
  }
  for (const [kind, nameKey, idKey] of [
    ["topic", "topicName", "topicId"], ["subtopic", "subtopic", "subtopicId"],
    ["board", "board", "boardId"], ["organization", "organization", "organizationId"],
    ["contest", "contest", "contestId"], ["role", "role", "roleId"],
    ["difficulty", "difficulty", "difficultyId"],
  ]) {
    const value = cleanEntityName(body[nameKey]);
    const parentId = kind === "topic" ? disciplineId : kind === "subtopic" ? values.topicId : null;
    const scope = kind === "topic" ? {table:"topics",where:"discipline_id=?",args:[parentId]} :
      kind === "subtopic" ? {table:"subtopics",where:"topic_id=?",args:[parentId]} :
      {table:"catalog_entities",where:"kind=?",args:[kind]};
    const row = value ? await db.prepare(`SELECT id,name,active FROM ${scope.table} WHERE ${scope.where} AND normalized_name=?`)
      .bind(...scope.args, normalizeEntityName(value)).first<{id:number;name:string;active:number}>() : null;
    // Invalid hierarchy IDs must be rejected even if the supplied name is valid elsewhere.
    if ((kind === "topic" || kind === "subtopic") && Number(body[idKey] || 0)) {
      const valid = await db.prepare(`SELECT id FROM ${scope.table} WHERE ${scope.where} AND id=? AND active=1`).bind(...scope.args, Number(body[idKey])).first();
      if (!valid) error = "O assunto ou subassunto não pertence à hierarquia selecionada ou está inativo.";
    }
    if (row && !row.active) error = `O cadastro “${row.name}” está inativo. Reative-o nas configurações ou escolha outro.`;
    values[nameKey] = row?.name || value || null;
    values[idKey] = row?.active ? Number(row.id) : null;
    if (value && !row) missing.push({kind,value,normalized:normalizeEntityName(value)});
  }
  return {values,missing,error};
}
