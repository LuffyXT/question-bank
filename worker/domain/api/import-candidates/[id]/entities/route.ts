import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { cleanEntityName, isCatalogKind, normalizeEntityName, slugifyEntity } from "@/lib/entities";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };

const catalogColumns = {
  board:["board_id","board"], organization:["organization_id","organization"],
  contest:["contest_id","contest"], role:["role_id","role"], difficulty:["difficulty_id","difficulty"],
} as const;

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    const body = (await request.json()) as { kind?:unknown; value?:unknown; applyAll?:unknown };
    const kind = String(body.kind || "");
    const value = cleanEntityName(body.value);
    const normalized = normalizeEntityName(value);
    if (!id || !["discipline","topic","subtopic","board","organization","contest","role","difficulty"].includes(kind) || !value) {
      return NextResponse.json({ error:"Entidade inválida." }, { status:400 });
    }
    const db = getD1();
    const candidate = await db.prepare("SELECT * FROM import_candidates WHERE id=?").bind(id).first<Record<string,unknown>>();
    if (!candidate) return NextResponse.json({ error:"Candidato não encontrado." }, { status:404 });
    if (!["Pendente", "Revisada"].includes(String(candidate.review_state))) {
      return NextResponse.json({error:"Este candidato não está mais em revisão."},{status:409});
    }
    const detected = JSON.parse(String(candidate.missing_entities_json || "[]")) as Array<{kind:string;normalized:string}>;
    if (!detected.some((entry)=>entry.kind===kind && entry.normalized===normalized)) {
      return NextResponse.json({error:"Esta pendência já foi resolvida. Atualize a revisão."},{status:409});
    }
    const parentId=kind==="topic"?Number(candidate.discipline_id||0):kind==="subtopic"?Number(candidate.topic_id||0):0;
    if(kind==="topic"&&!parentId)return NextResponse.json({error:"Vincule primeiro a disciplina."},{status:409});
    if(kind==="subtopic"){
      if(!parentId)return NextResponse.json({error:"Vincule primeiro o assunto."},{status:409});
      if(!await db.prepare("SELECT t.id FROM topics t WHERE t.id=? AND t.discipline_id=?").bind(parentId,Number(candidate.discipline_id||0)).first())return NextResponse.json({error:"O assunto não pertence à disciplina desta questão."},{status:409});
    }
    if(!["discipline","topic","subtopic"].includes(kind)&&!isCatalogKind(kind))return NextResponse.json({error:"Categoria inválida."},{status:400});
    const scope=kind==="discipline"?{table:"disciplines",where:"normalized_name=?",args:[normalized]}:
      kind==="topic"?{table:"topics",where:"discipline_id=? AND normalized_name=?",args:[parentId,normalized]}:
      kind==="subtopic"?{table:"subtopics",where:"topic_id=? AND normalized_name=?",args:[parentId,normalized]}:
      {table:"catalog_entities",where:"kind=? AND normalized_name=?",args:[kind,normalized]};
    const existing=await db.prepare(`SELECT id,name,active FROM ${scope.table} WHERE ${scope.where}`).bind(...scope.args).first<{id:number;name:string;active:number}>();
    if (existing && !existing.active) return NextResponse.json({error:"Este cadastro está inativo. Reative-o nas configurações antes de vincular."},{status:409});
    if (kind === "topic" && !await db.prepare("SELECT id FROM disciplines WHERE id=? AND active=1").bind(parentId).first()) return NextResponse.json({error:"Selecione uma disciplina ativa antes de criar o assunto."},{status:409});
    if (kind === "subtopic" && !await db.prepare("SELECT id FROM topics WHERE id=? AND active=1").bind(parentId).first()) return NextResponse.json({error:"Selecione um assunto ativo antes de criar o subassunto."},{status:409});
    const insert=!existing?(kind==="discipline"?db.prepare("INSERT INTO disciplines (name,slug,normalized_name,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)").bind(value,slugifyEntity(value),normalized):
      kind==="topic"?db.prepare("INSERT INTO topics (discipline_id,name,normalized_name,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)").bind(parentId,value,normalized):
      kind==="subtopic"?db.prepare("INSERT INTO subtopics (topic_id,name,normalized_name) VALUES (?,?,?)").bind(parentId,value,normalized):
      db.prepare("INSERT INTO catalog_entities (kind,name,normalized_name) VALUES (?,?,?)").bind(kind,value,normalized)):null;
    const reference=existing?"?":`(SELECT id FROM ${scope.table} WHERE ${scope.where})`;
    const referenceArgs=existing?[Number(existing.id)]:scope.args;
    const rows = body.applyAll ? await db.prepare("SELECT id,discipline_id,topic_id,missing_entities_json FROM import_candidates WHERE import_id=? AND review_state IN ('Pendente','Revisada')").bind(Number(candidate.import_id)).all<{id:number;discipline_id:number|null;topic_id:number|null;missing_entities_json:string}>() : {results:[{id,discipline_id:Number(candidate.discipline_id)||null,topic_id:Number(candidate.topic_id)||null,missing_entities_json:String(candidate.missing_entities_json||"[]")}]};
    const writes:D1PreparedStatement[]=[];
    let linked=0;
    for (const row of rows.results ?? []) {
      if (kind === "topic" && Number(row.discipline_id) !== Number(candidate.discipline_id)) continue;
      if (kind === "subtopic" && Number(row.topic_id) !== Number(candidate.topic_id)) continue;
      let missing:Array<{kind:string;value:string;normalized:string}>=[];
      try { missing=JSON.parse(row.missing_entities_json||"[]"); } catch {}
      if (!missing.some((entry)=>entry.kind===kind&&entry.normalized===normalized)) continue;
      linked+=1;
      writes.push(db.prepare("UPDATE import_candidates SET review_state='Pendente' WHERE id=?").bind(row.id));
      const remaining=missing.filter((entry)=>!(entry.kind===kind&&entry.normalized===normalized));
      if (kind==="discipline") writes.push(db.prepare(`UPDATE import_candidates SET discipline_id=${reference},missing_entities_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(...referenceArgs,JSON.stringify(remaining),row.id));
      else if(kind==="topic") writes.push(db.prepare(`UPDATE import_candidates SET topic_id=${reference},topic_name=?,missing_entities_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(...referenceArgs,value,JSON.stringify(remaining),row.id));
      else if(kind==="subtopic") writes.push(db.prepare(`UPDATE import_candidates SET subtopic_id=${reference},subtopic=?,missing_entities_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(...referenceArgs,value,JSON.stringify(remaining),row.id));
      else if(isCatalogKind(kind)) { const [fk,legacy]=catalogColumns[kind]; writes.push(db.prepare(`UPDATE import_candidates SET ${fk}=${reference},${legacy}=?,missing_entities_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(...referenceArgs,value,JSON.stringify(remaining),row.id)); }
      if (!remaining.length) writes.push(db.prepare(`UPDATE import_candidates SET warnings=(
        SELECT json_group_array(value) FROM json_each(import_candidates.warnings)
        WHERE value<>'Há entidades explícitas ainda não cadastradas. Use Criar e vincular.') WHERE id=?`).bind(row.id));
    }
    if (!linked) return NextResponse.json({error:"A pendência mudou. Atualize a revisão antes de criar a entidade."},{status:409});
    writes.push(db.prepare("UPDATE imports SET last_activity_at=CURRENT_TIMESTAMP WHERE id=?").bind(Number(candidate.import_id)));
    await db.batch([...(insert?[insert]:[]),...writes]);
    const linkedEntity=await db.prepare(`SELECT id FROM ${scope.table} WHERE ${scope.where}`).bind(...scope.args).first<{id:number}>();
    if(!linkedEntity)throw new Error("entity_create_link_failed");
    const entityId=Number(linkedEntity.id);
    return NextResponse.json({ok:true,entityId,linked});
  } catch (error) {
    console.error("import_entity_create_link_failed",error);
    return NextResponse.json({error:"Não foi possível criar e vincular a entidade."},{status:500});
  }
}
