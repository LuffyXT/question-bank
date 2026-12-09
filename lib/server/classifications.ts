import { getD1 } from "@/db";
import { CLASSIFICATION_CONFIDENCES, isOneOf } from "@/lib/canonical-values";
import { normalizeEntityName } from "@/lib/entities";
import { classifyQuestionText } from "@/lib/import-parser";

type Row = Record<string, string | number | null>;
type Catalog = { disciplines: Row[]; topics: Row[]; subtopics: Row[] };
type Plan = {
  id: number; disciplineId: number; topicId: number | null; newTopic: string | null;
  topicNormalized: string | null; subtopicId: number | null; subtopic: string | null;
  method: string; confidence: string; review: number;
};
export type ClassificationIssue = { id: number; reason: string };
export class ClassificationValidationError extends Error {
  constructor(message: string, public status = 400, public issues: ClassificationIssue[] = []) { super(message); }
}
const clean = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const idsFrom = (value: unknown) => Array.isArray(value)
  ? [...new Set(value.map(Number).filter((id) => Number.isInteger(id) && id > 0))] : [];
const number = (value: string | number | null) => Number(value);
const questionColumns = ["id", "discipline_id", "topic_id", "subtopic_id", "subtopic", "classification_method", "classification_confidence", "classification_review_required"];
const catalogColumns: Record<keyof Catalog, string[]> = {
  disciplines: ["id", "name", "active", "normalized_name"],
  topics: ["id", "discipline_id", "name", "active", "normalized_name"],
  subtopics: ["id", "topic_id", "name", "active", "normalized_name"],
};
const questionProjection = questionColumns.map((column) => `q.${column}`).join(", ");

export const pendingClassificationSql = `
  SELECT q.id, q.statement, q.discipline_id AS disciplineId,
    d.name AS disciplineName, t.name AS topicName, q.subtopic,
    q.classification_method AS classificationMethod,
    q.classification_confidence AS classificationConfidence,
    q.classification_review_required AS classificationReviewRequired,
    q.comment_review_status AS commentReviewStatus, q.source_type AS sourceType
  FROM questions q JOIN disciplines d ON d.id = q.discipline_id
  LEFT JOIN topics t ON t.id = q.topic_id
  WHERE q.classification_review_required = 1
  ORDER BY q.updated_at DESC, q.id DESC LIMIT 500
`;
export function mapPending(rows: Record<string, unknown>[]) {
  return rows.map((row) => ({ ...row, id: Number(row.id), disciplineId: Number(row.disciplineId), classificationReviewRequired: Boolean(row.classificationReviewRequired) }));
}

function chainError(row: Row, catalog: Catalog, requireResolved: boolean): string | null {
  const discipline = catalog.disciplines.find((d) => d.id === row.discipline_id);
  if (!discipline) return "A disciplina registrada não existe.";
  const topic = catalog.topics.find((t) => t.id === row.topic_id);
  if (row.topic_id !== null && (!topic || topic.discipline_id !== row.discipline_id)) return "O assunto não pertence à disciplina registrada.";
  const subtopic = catalog.subtopics.find((s) => s.id === row.subtopic_id);
  if (row.subtopic_id !== null && (!subtopic || !topic || subtopic.topic_id !== topic.id)) return "O subassunto não pertence ao assunto registrado.";
  if (requireResolved && ((subtopic && row.subtopic !== subtopic.name) || (!subtopic && clean(row.subtopic))))
    return "O subassunto não está vinculado ao nome canônico. Selecione ou crie o cadastro no editor da questão antes de confirmar.";
  return null;
}

function resolveTopic(catalog: Catalog, disciplineId: number, name: string | null) {
  const normalized = name ? normalizeEntityName(name) : null;
  // Normalize in memory: legacy normalized_name='' must not cause a write/backfill.
  const matches = name ? catalog.topics.filter((t) => t.discipline_id === disciplineId && normalizeEntityName(String(t.name)) === normalized) : [];
  return { normalized, matches, topic: matches.length === 1 ? matches[0] : null };
}
function resolveSubtopic(catalog: Catalog, topicId: number | null, name: string | null) {
  return name && topicId ? catalog.subtopics.filter((s) => s.topic_id === topicId && normalizeEntityName(String(s.name)) === normalizeEntityName(name)) : [];
}

export async function planClassification(body: Record<string, unknown>) {
  const db = getD1(), action = String(body.action || ""), automatic = action === "reclassify-automatic";
  if (!["update-one", "batch-apply", "confirm", "reclassify-automatic"].includes(action)) throw new ClassificationValidationError("Ação de classificação inválida.");
  const ids = idsFrom(body.ids);
  if (!automatic && !ids.length) throw new ClassificationValidationError("Selecione pelo menos uma questão.");
  const catalogResults = await db.batch((Object.keys(catalogColumns) as (keyof Catalog)[]).map((table) => db.prepare(`SELECT ${catalogColumns[table].join(",")} FROM ${table} ORDER BY id`)));
  const catalog: Catalog = { disciplines: catalogResults[0].results as Row[], topics: catalogResults[1].results as Row[], subtopics: catalogResults[2].results as Row[] };
  const inputSql = `COALESCE(bt.content, '') || char(10) || q.statement || char(10) || COALESCE((SELECT group_concat(qo.content, ' ') FROM question_options qo WHERE qo.question_id=q.id), '')`;
  const response = automatic
    ? await db.prepare(`SELECT ${questionProjection}, ${inputSql} AS input FROM questions q LEFT JOIN base_texts bt ON bt.id=q.base_text_id WHERE q.classification_method = 'Automática' ORDER BY q.id`).all<Row>()
    : await db.prepare(`SELECT ${questionProjection} FROM questions q WHERE q.id IN (SELECT value FROM json_each(?)) ORDER BY q.id`).bind(JSON.stringify(ids)).all<Row>();
  const records = response.results ?? [];
  const missing = automatic ? [] : ids.filter((id) => !records.some((q) => q.id === id));
  if (missing.length) throw new ClassificationValidationError("Há questões que não existem mais. Atualize a fila e revise a seleção.", 404, missing.map((id) => ({ id, reason: "Questão não encontrada." })));
  const plans: Plan[] = [], unresolved: ClassificationIssue[] = [], skippedIds: number[] = [];
  const previous = (row: Row): Plan => ({ id: number(row.id), disciplineId: number(row.discipline_id), topicId: row.topic_id === null ? null : number(row.topic_id), newTopic: null, topicNormalized: null, subtopicId: row.subtopic_id === null ? null : number(row.subtopic_id), subtopic: row.subtopic as string | null, method: String(row.classification_method), confidence: String(row.classification_confidence), review: number(row.classification_review_required) });

  if (action === "confirm") {
    const issues: ClassificationIssue[] = [];
    for (const row of records) {
      if (row.classification_method === "Manual") { skippedIds.push(number(row.id)); continue; }
      const reason = chainError(row, catalog, true);
      if (reason) issues.push({ id: number(row.id), reason });
      else plans.push({ ...previous(row), method: "Confirmada manualmente", review: 0 });
    }
    if (issues.length) throw new ClassificationValidationError("A seleção contém classificações não resolvidas. Regularize os vínculos no editor da questão antes de confirmar.", 400, issues);
  } else if (!automatic) {
    const disciplineId = Number(body.disciplineId || 0), confidence = clean(body.classificationConfidence) || "Alta";
    if (!disciplineId || !isOneOf(CLASSIFICATION_CONFIDENCES, confidence)) throw new ClassificationValidationError("Informe disciplina e confiança válidas.");
    const discipline = catalog.disciplines.find((d) => d.id === disciplineId);
    if (!discipline) throw new ClassificationValidationError("Disciplina não encontrada.", 404);
    const fail = (message: string): never => { throw new ClassificationValidationError(message, 400, ids.map((id) => ({ id, reason: message }))); };
    if (!discipline.active) fail("Selecione uma disciplina ativa.");
    const topicName = clean(body.topicName), subtopicName = clean(body.subtopic);
    const { topic, matches, normalized } = resolveTopic(catalog, disciplineId, topicName);
    if (matches.length > 1) fail("Há assuntos homônimos na mesma disciplina. Regularize o catálogo em Configurações.");
    if (topic && !topic.active) fail("O assunto está inativo. Reative o cadastro em Configurações ou selecione outro.");
    const subs = resolveSubtopic(catalog, topic ? number(topic.id) : null, subtopicName);
    if (subtopicName && (subs.length !== 1 || !subs[0].active)) fail("Subassunto não encontrado, ambíguo ou inativo neste assunto. Selecione ou crie o subassunto no editor da questão antes de salvar.");
    const sub = subtopicName ? subs[0] : null;
    for (const row of records) plans.push({ id: number(row.id), disciplineId, topicId: topic ? number(topic.id) : null, newTopic: topicName && !topic ? topicName : null, topicNormalized: normalized, subtopicId: sub ? number(sub.id) : null, subtopic: sub ? String(sub.name) : null, method: "Confirmada manualmente", confidence, review: 0 });
  } else {
    for (const row of records) {
      const suggestion = classifyQuestionText(String(row.input));
      const disciplines = catalog.disciplines.filter((d) => d.name === suggestion.discipline && d.active);
      const fallback = (reason: string) => {
        const invalid = chainError(row, catalog, row.subtopic_id !== null);
        if (invalid) throw new ClassificationValidationError("Há uma hierarquia anterior inválida. Regularize a questão antes de reclassificar o conjunto.", 400, [{ id: number(row.id), reason: invalid }]);
        plans.push({ ...previous(row), confidence: "Baixa", review: 1 });
        unresolved.push({ id: number(row.id), reason });
      };
      if (disciplines.length !== 1) { fallback("A sugestão não identifica uma disciplina ativa inequívoca."); continue; }
      const disciplineId = number(disciplines[0].id), { topic, matches, normalized } = resolveTopic(catalog, disciplineId, suggestion.topic);
      if (matches.length > 1 || (topic && !topic.active)) { fallback("O assunto sugerido está ambíguo ou inativo."); continue; }
      const subs = resolveSubtopic(catalog, topic ? number(topic.id) : null, suggestion.subtopic);
      const sub = suggestion.subtopic && subs.length === 1 && subs[0].active ? subs[0] : null;
      const pending = Boolean(suggestion.subtopic && !sub);
      if (pending) unresolved.push({ id: number(row.id), reason: "Subassunto sugerido sem vínculo ativo inequívoco. Use o editor da questão para selecionar ou criar o cadastro." });
      plans.push({ id: number(row.id), disciplineId, topicId: topic ? number(topic.id) : null, newTopic: !pending && !topic ? suggestion.topic : null, topicNormalized: normalized, subtopicId: sub ? number(sub.id) : null, subtopic: sub ? String(sub.name) : suggestion.subtopic, method: "Automática", confidence: suggestion.confidence, review: pending || suggestion.reviewRequired ? 1 : 0 });
    }
  }
  return { catalog, records, plans, automatic, skippedIds, unresolved, inputSql };
}

export type ClassificationPlan = Awaited<ReturnType<typeof planClassification>>;
// D1 batch is one SQL transaction. A SELECT assertion MUST throw even when an
// UPDATE would match zero rows. JSON's malformed-input error is intentional and
// tested against real Miniflare D1; no schema, sentinel row or taxonomy is added.
function assertion(condition: string) {
  return `SELECT CASE WHEN (${condition}) THEN 1 ELSE json_extract('CLASSIFICATION_CONFLICT', '$') END AS classification_guard`;
}
const finalTopic = `(CASE WHEN json_extract(p.value,'$.newTopic') IS NOT NULL THEN
 (SELECT t.id FROM topics t WHERE t.discipline_id=json_extract(p.value,'$.disciplineId') AND t.name=json_extract(p.value,'$.newTopic') AND t.normalized_name=json_extract(p.value,'$.topicNormalized'))
 ELSE json_extract(p.value,'$.topicId') END)`;

export function classificationStatements(plan: ClassificationPlan) {
  const db = getD1(), payload = JSON.stringify(plan);
  const sameCatalog = (Object.keys(catalogColumns) as (keyof Catalog)[]).map((table) => `
    (SELECT COUNT(*) FROM ${table}) = json_array_length(?1, '$.catalog.${table}') AND NOT EXISTS (
      SELECT 1 FROM json_each(?1, '$.catalog.${table}') s LEFT JOIN ${table} c ON c.id=json_extract(s.value,'$.id')
      WHERE c.id IS NULL OR ${catalogColumns[table].map((c) => `c.${c} IS NOT json_extract(s.value,'$.${c}')`).join(" OR ")})`).join(" AND ");
  const sameRecords = `NOT EXISTS (SELECT 1 FROM json_each(?1,'$.records') s LEFT JOIN questions q ON q.id=json_extract(s.value,'$.id') LEFT JOIN base_texts bt ON bt.id=q.base_text_id
    WHERE q.id IS NULL OR ${questionColumns.map((c) => `q.${c} IS NOT json_extract(s.value,'$.${c}')`).join(" OR ")}
    ${plan.automatic ? `OR (${plan.inputSql}) IS NOT json_extract(s.value,'$.input')` : ""})`;
  const sameScope = plan.automatic ? `(SELECT COUNT(*) FROM questions WHERE classification_method='Automática')=json_array_length(?1,'$.records')` : "1";
  const guardBefore = db.prepare(assertion(`${sameCatalog} AND ${sameRecords} AND ${sameScope}`)).bind(payload);
  const insert = db.prepare(`INSERT INTO topics(discipline_id,name,normalized_name,updated_at)
    SELECT DISTINCT json_extract(p.value,'$.disciplineId'),json_extract(p.value,'$.newTopic'),json_extract(p.value,'$.topicNormalized'),CURRENT_TIMESTAMP
    FROM json_each(?1,'$.plans') p WHERE json_extract(p.value,'$.newTopic') IS NOT NULL`).bind(payload);
  const fields: Record<string, string> = {
    discipline_id: "disciplineId", topic_id: "topicId", subtopic_id: "subtopicId", subtopic: "subtopic",
    classification_method: "method", classification_confidence: "confidence", classification_review_required: "review",
  };
  const valueFor = (field: string, key: string) => field === "topic_id" ? finalTopic : `json_extract(p.value,'$.${key}')`;
  const update = db.prepare(`UPDATE questions SET ${Object.entries(fields).map(([field, key]) => `${field}=(SELECT ${valueFor(field,key)} FROM json_each(?1,'$.plans') p WHERE json_extract(p.value,'$.id')=questions.id)`).join(",")},updated_at=CURRENT_TIMESTAMP
    WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?1,'$.plans'))`).bind(payload);
  const finalRows = `NOT EXISTS (SELECT 1 FROM json_each(?1,'$.plans') p
    LEFT JOIN questions q ON q.id=json_extract(p.value,'$.id') LEFT JOIN disciplines d ON d.id=q.discipline_id
    LEFT JOIN topics t ON t.id=q.topic_id LEFT JOIN subtopics s ON s.id=q.subtopic_id
    WHERE q.id IS NULL OR d.id IS NULL
      OR ${Object.entries(fields).map(([field,key]) => `q.${field} IS NOT ${valueFor(field,key)}`).join(" OR ")}
      OR (json_extract(p.value,'$.newTopic') IS NOT NULL AND q.topic_id IS NULL)
      OR (q.topic_id IS NOT NULL AND (t.id IS NULL OR t.discipline_id IS NOT q.discipline_id))
      OR (q.subtopic_id IS NOT NULL AND (s.id IS NULL OR q.topic_id IS NULL OR s.topic_id IS NOT q.topic_id))
      OR (q.subtopic_id IS NOT NULL AND q.subtopic IS NOT s.name)
      OR (q.classification_review_required=0 AND q.subtopic_id IS NULL AND NULLIF(trim(q.subtopic),'') IS NOT NULL))`;
  // changes() is checked INSIDE the batch, immediately after the UPDATE. It also
  // detects ignored/no-op matches even if the old fields already equal the plan.
  const guardAfter = assertion(`changes()=json_array_length(?1,'$.plans') AND ${finalRows}`);
  return [guardBefore, insert, update, db.prepare(guardAfter).bind(payload), db.prepare(pendingClassificationSql)];
}
