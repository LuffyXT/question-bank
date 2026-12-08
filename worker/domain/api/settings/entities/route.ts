import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { entityImpact, deleteEntity } from "@/lib/server/deletion";
import {
  cleanEntityName,
  entityLabels,
  normalizeEntityName,
  slugifyEntity,
  type EntityKind,
} from "@/lib/entities";

export const dynamic = "force-dynamic";

const catalogColumns = {
  board: ["board_id", "board"],
  organization: ["organization_id", "organization"],
  contest: ["contest_id", "contest"],
  role: ["role_id", "role"],
  difficulty: ["difficulty_id", "difficulty"],
} as const;

export function validKind(value: unknown): value is EntityKind {
  return ["discipline", "topic", "subtopic", "board", "organization", "contest", "role", "difficulty"].includes(String(value));
}

type ExistingEntity = { id: number; name: string; active: number; sortOrder: number; parentId?: number | null };
async function entityExists(kind: EntityKind, id: number) {
  const db = getD1();
  if (kind === "discipline") return db.prepare("SELECT id, name, active, sort_order AS sortOrder FROM disciplines WHERE id = ?").bind(id).first<ExistingEntity>();
  if (kind === "topic") return db.prepare("SELECT id, name, active, sort_order AS sortOrder, discipline_id AS parentId FROM topics WHERE id = ?").bind(id).first<ExistingEntity>();
  if (kind === "subtopic") return db.prepare("SELECT id, name, active, sort_order AS sortOrder, topic_id AS parentId FROM subtopics WHERE id = ?").bind(id).first<ExistingEntity>();
  return db.prepare("SELECT id, name, active, sort_order AS sortOrder FROM catalog_entities WHERE id = ? AND kind = ?").bind(id, kind).first<ExistingEntity>();
}

const MAX_SORT_ORDER = 100_000;

export async function GET(request: NextRequest) {
  try {
    if(request.nextUrl.searchParams.get("impact")==="1"){
      const kind=request.nextUrl.searchParams.get("kind"),id=Number(request.nextUrl.searchParams.get("id"));
      if(!validKind(kind))return NextResponse.json({error:"Categoria inválida."},{status:400});
      const impact=await entityImpact(kind,id);
      return impact?NextResponse.json({impact}):NextResponse.json({error:"Entidade não encontrada."},{status:404});
    }
    await ensureDefaultDisciplines();
    const db = getD1();
    const [disciplines, topics, subtopics, catalogs, imports, logCount] = await db.batch([
      db.prepare(`SELECT d.id, 'discipline' AS kind, d.name, d.normalized_name AS normalizedName,
        d.active, d.sort_order AS sortOrder, NULL AS parentId, NULL AS parentName,
        ((SELECT COUNT(*) FROM questions q WHERE q.discipline_id=d.id) +
         (SELECT COUNT(*) FROM import_candidates c WHERE c.discipline_id=d.id) +
         (SELECT COUNT(*) FROM topics t WHERE t.discipline_id=d.id)) AS relatedCount
        FROM disciplines d ORDER BY d.sort_order, d.name`),
      db.prepare(`SELECT t.id, 'topic' AS kind, t.name, t.normalized_name AS normalizedName,
        t.active, t.sort_order AS sortOrder, t.discipline_id AS parentId, d.name AS parentName,
        ((SELECT COUNT(*) FROM questions q WHERE q.topic_id=t.id) +
         (SELECT COUNT(*) FROM import_candidates c WHERE c.topic_id=t.id) +
         (SELECT COUNT(*) FROM subtopics s WHERE s.topic_id=t.id)) AS relatedCount
        FROM topics t JOIN disciplines d ON d.id=t.discipline_id ORDER BY d.name, t.sort_order, t.name`),
      db.prepare(`SELECT s.id, 'subtopic' AS kind, s.name, s.normalized_name AS normalizedName,
        s.active, s.sort_order AS sortOrder, s.topic_id AS parentId,
        d.name || ' → ' || t.name AS parentName,
        ((SELECT COUNT(*) FROM questions q WHERE q.subtopic_id=s.id) +
         (SELECT COUNT(*) FROM import_candidates c WHERE c.subtopic_id=s.id)) AS relatedCount
        FROM subtopics s JOIN topics t ON t.id=s.topic_id JOIN disciplines d ON d.id=t.discipline_id
        ORDER BY d.name, t.name, s.sort_order, s.name`),
      db.prepare(`SELECT e.id, e.kind, e.name, e.normalized_name AS normalizedName,
        e.active, e.sort_order AS sortOrder, NULL AS parentId, NULL AS parentName,
        (CASE e.kind
          WHEN 'board' THEN (SELECT COUNT(*) FROM questions q WHERE q.board_id=e.id) + (SELECT COUNT(*) FROM import_candidates c WHERE c.board_id=e.id)
          WHEN 'organization' THEN (SELECT COUNT(*) FROM questions q WHERE q.organization_id=e.id) + (SELECT COUNT(*) FROM import_candidates c WHERE c.organization_id=e.id)
          WHEN 'contest' THEN (SELECT COUNT(*) FROM questions q WHERE q.contest_id=e.id) + (SELECT COUNT(*) FROM import_candidates c WHERE c.contest_id=e.id)
          WHEN 'role' THEN (SELECT COUNT(*) FROM questions q WHERE q.role_id=e.id) + (SELECT COUNT(*) FROM import_candidates c WHERE c.role_id=e.id)
          WHEN 'difficulty' THEN (SELECT COUNT(*) FROM questions q WHERE q.difficulty_id=e.id) + (SELECT COUNT(*) FROM import_candidates c WHERE c.difficulty_id=e.id)
          ELSE 0 END) AS relatedCount
        FROM catalog_entities e ORDER BY e.kind, e.sort_order, e.name`),
      db.prepare(`SELECT id, original_name AS originalName, status, detected_question_count AS candidateCount,
        imported_at AS importedAt, updated_at AS updatedAt,
        COALESCE(NULLIF(last_activity_at,''), updated_at) AS lastActivityAt,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id=imports.id AND c.review_state='Importada') AS confirmedCount
        FROM imports WHERE is_finalized=0 AND status NOT IN ('Importado','Efetivada')
        ORDER BY imported_at DESC LIMIT 100`),
      db.prepare("SELECT COUNT(*) AS count FROM technical_logs"),
    ]);
    return NextResponse.json({
      entities: [...(disciplines.results ?? []), ...(topics.results ?? []), ...(subtopics.results ?? []), ...(catalogs.results ?? [])],
      temporaryImports: imports.results ?? [],
      technicalLogCount: Number((logCount.results?.[0] as { count?: number } | undefined)?.count ?? 0),
    });
  } catch (error) {
    console.error("settings_entities_load_failed", error);
    return NextResponse.json({ error: "Não foi possível carregar as configurações." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
    const body = (await request.json()) as Record<string, unknown>;
    if (!validKind(body.kind)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });
    const kind = body.kind;
    const name = cleanEntityName(body.name);
    const normalized = normalizeEntityName(name);
    const parentId = Number(body.parentId || 0);
    if (name.length < 2 || !normalized) return NextResponse.json({ error: "Informe um nome válido." }, { status: 400 });
    const db = getD1();
    if (kind === "topic" && (!parentId || !await db.prepare("SELECT id FROM disciplines WHERE id=? AND active=1").bind(parentId).first()))
      return NextResponse.json({error:"Selecione uma disciplina ativa antes de criar o assunto."},{status:400});
    if (kind === "subtopic" && (!parentId || !await db.prepare("SELECT t.id FROM topics t JOIN disciplines d ON d.id=t.discipline_id WHERE t.id=? AND t.active=1 AND d.active=1").bind(parentId).first()))
      return NextResponse.json({error:"Selecione um assunto ativo da disciplina antes de criar o subassunto."},{status:400});
    let existing: unknown;
    if (kind === "discipline") existing = await db.prepare("SELECT id FROM disciplines WHERE normalized_name=? OR slug=?").bind(normalized, slugifyEntity(name)).first();
    else if (kind === "topic") existing = parentId ? await db.prepare("SELECT id FROM topics WHERE discipline_id=? AND normalized_name=?").bind(parentId, normalized).first() : true;
    else if (kind === "subtopic") existing = parentId ? await db.prepare("SELECT id FROM subtopics WHERE topic_id=? AND normalized_name=?").bind(parentId, normalized).first() : true;
    else existing = await db.prepare("SELECT id FROM catalog_entities WHERE kind=? AND normalized_name=?").bind(kind, normalized).first();
    if (existing) return NextResponse.json({ error: parentId ? "Já existe uma entidade cadastrada com este nome." : kind === "topic" || kind === "subtopic" ? "Escolha a entidade superior." : "Já existe uma entidade cadastrada com este nome." }, { status: 409 });
    let entity;
    if (kind === "discipline") {
      entity = await db.prepare("INSERT INTO disciplines (name,slug,normalized_name,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) RETURNING id,name").bind(name, slugifyEntity(name), normalized).first();
    } else if (kind === "topic") {
      entity = await db.prepare("INSERT INTO topics (discipline_id,name,normalized_name,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) RETURNING id,name").bind(parentId, name, normalized).first();
    } else if (kind === "subtopic") {
      entity = await db.prepare("INSERT INTO subtopics (topic_id,name,normalized_name) VALUES (?,?,?) RETURNING id,name").bind(parentId, name, normalized).first();
    } else {
      entity = await db.prepare("INSERT INTO catalog_entities (kind,name,normalized_name) VALUES (?,?,?) RETURNING id,name").bind(kind, name, normalized).first();
    }
    await db.prepare("INSERT INTO technical_logs (category,message,metadata) VALUES ('Configuração',?,?)").bind(`${entityLabels[kind]} criada.`, JSON.stringify({ kind, id: entity?.id })).run();
    return NextResponse.json({ entity }, { status: 201 });
  } catch (error) {
    console.error("settings_entity_create_failed", error);
    return NextResponse.json({ error: "Não foi possível criar a entidade." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (!validKind(body.kind)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });
    const kind = body.kind;
    const id = Number(body.id || 0);
    const action = String(body.action || "update");
    const source = id ? await entityExists(kind, id) : null;
    if (!source) return NextResponse.json({ error: "Entidade não encontrada." }, { status: 404 });
    const db = getD1();

    if (action === "toggle") {
      const active = body.active ? 1 : 0;
      const table = kind === "discipline" ? "disciplines" : kind === "topic" ? "topics" : kind === "subtopic" ? "subtopics" : "catalog_entities";
      await db.prepare(`UPDATE ${table} SET active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(active, id).run();
      return NextResponse.json({ ok: true });
    }

    if (action === "merge") {
      const targetId = Number(body.targetId || 0);
      const target = targetId && targetId !== id ? await entityExists(kind, targetId) : null;
      if (!target) return NextResponse.json({ error: "Escolha uma entidade de destino válida." }, { status: 400 });
      const statements: D1PreparedStatement[] = [];
      if (kind === "discipline") {
        const sourceTopics = await db.prepare("SELECT id,name,normalized_name FROM topics WHERE discipline_id=?").bind(id).all<{id:number;name:string;normalized_name:string}>();
        for (const topic of sourceTopics.results ?? []) {
          const equivalent = await db.prepare("SELECT id FROM topics WHERE discipline_id=? AND normalized_name=?").bind(targetId, topic.normalized_name).first<{id:number}>();
          if (equivalent) {
            const children = await db.prepare("SELECT id,normalized_name FROM subtopics WHERE topic_id=?").bind(topic.id).all<{id:number;normalized_name:string}>();
            for (const child of children.results ?? []) {
              const targetChild = await db.prepare("SELECT id FROM subtopics WHERE topic_id=? AND normalized_name=?").bind(equivalent.id, child.normalized_name).first<{id:number}>();
              if (targetChild) {
                statements.push(db.prepare("UPDATE questions SET subtopic_id=? WHERE subtopic_id=?").bind(targetChild.id, child.id));
                statements.push(db.prepare("UPDATE import_candidates SET subtopic_id=? WHERE subtopic_id=?").bind(targetChild.id, child.id));
                statements.push(db.prepare("DELETE FROM subtopics WHERE id=?").bind(child.id));
              } else statements.push(db.prepare("UPDATE subtopics SET topic_id=? WHERE id=?").bind(equivalent.id, child.id));
            }
            statements.push(db.prepare("UPDATE questions SET topic_id=? WHERE topic_id=?").bind(equivalent.id, topic.id));
            statements.push(db.prepare("UPDATE import_candidates SET topic_id=? WHERE topic_id=?").bind(equivalent.id, topic.id));
            statements.push(db.prepare("DELETE FROM topics WHERE id=?").bind(topic.id));
          } else statements.push(db.prepare("UPDATE topics SET discipline_id=? WHERE id=?").bind(targetId, topic.id));
        }
        statements.push(db.prepare("UPDATE questions SET discipline_id=? WHERE discipline_id=?").bind(targetId, id));
        statements.push(db.prepare("UPDATE import_candidates SET discipline_id=? WHERE discipline_id=?").bind(targetId, id));
        statements.push(db.prepare("DELETE FROM disciplines WHERE id=?").bind(id));
      } else if (kind === "topic") {
        const parent = await db.prepare("SELECT discipline_id FROM topics WHERE id=?").bind(targetId).first<{discipline_id:number}>();
        const children = await db.prepare("SELECT id,normalized_name FROM subtopics WHERE topic_id=?").bind(id).all<{id:number;normalized_name:string}>();
        for (const child of children.results ?? []) {
          const equivalent = await db.prepare("SELECT id,name FROM subtopics WHERE topic_id=? AND normalized_name=?").bind(targetId,child.normalized_name).first<{id:number;name:string}>();
          if(equivalent) {
            statements.push(db.prepare("UPDATE questions SET subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(equivalent.id,equivalent.name,child.id));
            statements.push(db.prepare("UPDATE import_candidates SET subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(equivalent.id,equivalent.name,child.id));
            statements.push(db.prepare("DELETE FROM subtopics WHERE id=?").bind(child.id));
          } else statements.push(db.prepare("UPDATE subtopics SET topic_id=? WHERE id=?").bind(targetId,child.id));
        }
        statements.push(db.prepare("UPDATE questions SET discipline_id=?,topic_id=? WHERE topic_id=?").bind(parent!.discipline_id,targetId,id));
        statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=? WHERE topic_id=?").bind(parent!.discipline_id,targetId,target.name,id));
        statements.push(db.prepare("DELETE FROM topics WHERE id=?").bind(id));
      } else if (kind === "subtopic") {
        const parent = await db.prepare("SELECT s.topic_id,t.discipline_id,t.name FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE s.id=?").bind(targetId).first<{topic_id:number;discipline_id:number;name:string}>();
        statements.push(db.prepare("UPDATE questions SET discipline_id=?,topic_id=?,subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(parent!.discipline_id,parent!.topic_id,targetId,target.name,id));
        statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=?,subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(parent!.discipline_id,parent!.topic_id,parent!.name,targetId,target.name,id));
        statements.push(db.prepare("DELETE FROM subtopics WHERE id=?").bind(id));
      } else {
        const [fk, legacy] = catalogColumns[kind];
        statements.push(db.prepare(`UPDATE questions SET ${fk}=?, ${legacy}=? WHERE ${fk}=?`).bind(targetId, target.name, id));
        statements.push(db.prepare(`UPDATE import_candidates SET ${fk}=?, ${legacy}=? WHERE ${fk}=?`).bind(targetId, target.name, id));
        statements.push(db.prepare("DELETE FROM catalog_entities WHERE id=?").bind(id));
      }
      statements.push(db.prepare("INSERT INTO technical_logs (category,message,metadata) VALUES ('Configuração','Entidades mescladas.',?)").bind(JSON.stringify({ kind, sourceId: id, targetId })));
      await db.batch(statements);
      return NextResponse.json({ ok: true, message: "Entidades mescladas." });
    }

    if (action !== "update") return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    // Edição completa em uma operação: nome, status, ordem de exibição e, em Assuntos/Subassuntos, o pai.
    // Campos omitidos mantêm o valor atual (um cliente antigo que só renomeia não zera a ordem nem o status).
    const name = cleanEntityName(body.name ?? source.name);
    const normalized = normalizeEntityName(name);
    if (name.length < 2 || !normalized) return NextResponse.json({ error: "Informe um nome válido, com pelo menos 2 caracteres." }, { status: 400 });
    const sortOrder = body.sortOrder === undefined ? Number(source.sortOrder ?? 0) : Number(body.sortOrder);
    if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > MAX_SORT_ORDER) return NextResponse.json({ error: `A ordem de exibição deve ser um número inteiro entre 0 e ${MAX_SORT_ORDER}.` }, { status: 400 });
    if (body.active !== undefined && typeof body.active !== "boolean" && body.active !== 0 && body.active !== 1) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    const active = body.active === undefined ? (source.active ? 1 : 0) : body.active ? 1 : 0;
    const currentParent = Number(source.parentId || 0);
    const parentId = kind === "topic" || kind === "subtopic" ? (body.parentId === undefined || body.parentId === null || body.parentId === "" ? currentParent : Number(body.parentId)) : 0;
    const parentChanged = (kind === "topic" || kind === "subtopic") && parentId !== currentParent;
    if ((kind === "topic" || kind === "subtopic") && (!Number.isSafeInteger(parentId) || parentId < 1)) return NextResponse.json({ error: kind === "topic" ? "Selecione a disciplina do assunto." : "Selecione o assunto do subassunto." }, { status: 400 });
    let topicParent: { discipline_id: number; name: string; active: number; disciplineActive: number } | null = null;
    if (kind === "topic") {
      const discipline = await db.prepare("SELECT id, active FROM disciplines WHERE id=?").bind(parentId).first<{ id: number; active: number }>();
      if (!discipline || (parentChanged && !discipline.active)) return NextResponse.json({ error: "Selecione uma disciplina ativa para o assunto." }, { status: 400 });
    } else if (kind === "subtopic") {
      topicParent = await db.prepare("SELECT t.discipline_id, t.name, t.active, d.active AS disciplineActive FROM topics t JOIN disciplines d ON d.id=t.discipline_id WHERE t.id=?").bind(parentId).first();
      if (!topicParent || (parentChanged && (!topicParent.active || !topicParent.disciplineActive))) return NextResponse.json({ error: "Selecione um assunto ativo, de uma disciplina ativa, para o subassunto." }, { status: 400 });
    }
    let duplicate: unknown;
    if (kind === "discipline") duplicate = await db.prepare("SELECT id FROM disciplines WHERE (normalized_name=? OR slug=?) AND id<>?").bind(normalized, slugifyEntity(name), id).first();
    else if (kind === "topic") duplicate = await db.prepare("SELECT id FROM topics WHERE discipline_id=? AND normalized_name=? AND id<>?").bind(parentId, normalized, id).first();
    else if (kind === "subtopic") duplicate = await db.prepare("SELECT id FROM subtopics WHERE topic_id=? AND normalized_name=? AND id<>?").bind(parentId, normalized, id).first();
    else duplicate = await db.prepare("SELECT id FROM catalog_entities WHERE kind=? AND normalized_name=? AND id<>?").bind(kind, normalized, id).first();
    if (duplicate) return NextResponse.json({ error: kind === "topic" ? "Já existe um assunto com este nome nesta disciplina." : kind === "subtopic" ? "Já existe um subassunto com este nome neste assunto." : "Já existe uma entidade cadastrada com este nome." }, { status: 409 });
    const statements: D1PreparedStatement[] = [];
    // Índices dos statements que movem questões, para informar quantas foram atualizadas.
    const questionMoves: number[] = [];
    if (kind === "discipline") {
      statements.push(db.prepare("UPDATE disciplines SET name=?,slug=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(name, slugifyEntity(name), normalized, active, sortOrder, id));
    } else if (kind === "topic") {
      const children = "SELECT id FROM subtopics WHERE topic_id=?";
      statements.push(db.prepare("UPDATE topics SET discipline_id=?,name=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(parentId, name, normalized, active, sortOrder, id));
      // Os subassuntos acompanham o assunto pela FK topic_id; questões e candidatas recebem a nova disciplina
      // (inclusive as ligadas só pelo subassunto) para não haver disciplina/assunto/subassunto incoerentes.
      questionMoves.push(statements.push(db.prepare("UPDATE questions SET discipline_id=?,updated_at=CURRENT_TIMESTAMP WHERE topic_id=? AND discipline_id<>?").bind(parentId, id, parentId)) - 1);
      questionMoves.push(statements.push(db.prepare(`UPDATE questions SET discipline_id=?,topic_id=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id IN (${children}) AND (topic_id IS NULL OR topic_id<>? OR discipline_id<>?)`).bind(parentId, id, id, id, parentId)) - 1);
      statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_name=?,updated_at=CURRENT_TIMESTAMP WHERE topic_id=?").bind(parentId, name, id));
      statements.push(db.prepare(`UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id IN (${children}) AND (topic_id IS NULL OR topic_id<>?)`).bind(parentId, id, name, id, id));
    } else if (kind === "subtopic") {
      statements.push(db.prepare("UPDATE subtopics SET topic_id=?,name=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(parentId, name, normalized, active, sortOrder, id));
      questionMoves.push(statements.push(db.prepare("UPDATE questions SET discipline_id=?,topic_id=?,subtopic=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id=?").bind(topicParent!.discipline_id, parentId, name, id)) - 1);
      statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=?,subtopic=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id=?").bind(topicParent!.discipline_id, parentId, topicParent!.name, name, id));
    } else {
      const [fk, legacy] = catalogColumns[kind];
      statements.push(db.prepare("UPDATE catalog_entities SET name=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND kind=?").bind(name, normalized, active, sortOrder, id, kind));
      statements.push(db.prepare(`UPDATE questions SET ${legacy}=? WHERE ${fk}=?`).bind(name, id));
      statements.push(db.prepare(`UPDATE import_candidates SET ${legacy}=? WHERE ${fk}=?`).bind(name, id));
    }
    statements.push(db.prepare("INSERT INTO technical_logs (category,message,metadata) VALUES ('Configuração',?,?)").bind("Cadastro atualizado.", JSON.stringify({ kind, id, parentChanged })));
    const results = await db.batch(statements);
    const movedQuestions = parentChanged ? questionMoves.reduce((total, index) => total + Number(results[index]?.meta?.changes ?? 0), 0) : 0;
    return NextResponse.json({ ok: true, parentChanged, movedQuestions, message: parentChanged ? `Cadastro atualizado; ${movedQuestions} questão(ões) acompanharam a nova hierarquia.` : "Cadastro atualizado." });
  } catch (error) {
    console.error("settings_entity_update_failed", error);
    return NextResponse.json({ error: "Não foi possível atualizar a entidade sem comprometer os relacionamentos." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const kindValue = request.nextUrl.searchParams.get("kind");
    const id = Number(request.nextUrl.searchParams.get("id") || 0);
    if (!validKind(kindValue)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });
    const result=await deleteEntity(kindValue,id,request.nextUrl.searchParams.get("permanent")==="1");
    if(result.blocked)return NextResponse.json({error:"Confira os relacionamentos antes de excluir permanentemente.",impact:result.impact},{status:409});
    const unlinked=result.unlinkedQuestions;
    return NextResponse.json({ ok: true, unlinkedQuestions: unlinked, message: unlinked ? `Cadastro excluído; ${unlinked} questão(ões) desvinculada(s), nenhuma apagada.` : "Cadastro excluído." });
  } catch (error) {
    if (error instanceof Error && error.message === "Entidade não encontrada.") return NextResponse.json({ error: error.message }, { status: 404 });
    console.error("settings_entity_delete_failed", error);
    return NextResponse.json({ error: "A exclusão não foi concluída. Se havia imagens, consulte os relacionamentos antes de tentar novamente." }, { status: 500 });
  }
}
