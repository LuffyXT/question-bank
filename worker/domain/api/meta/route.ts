import { NextRequest, NextResponse } from "next/server";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { getD1 } from "@/db";
import { cleanEntityName, normalizeEntityName, slugifyEntity } from "@/lib/entities";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
    const includeInactive = request.nextUrl.searchParams.get("includeInactive") === "1";
    const db = getD1();
    const active = includeInactive ? "" : " WHERE active = 1";
    const [disciplines, topics, subtopics, catalogs, years] = await db.batch<Record<string, unknown>>([
      db.prepare(`SELECT id, name, slug, normalized_name AS normalizedName, active, sort_order AS sortOrder FROM disciplines${active} ORDER BY sort_order, name`),
      db.prepare(`SELECT id, discipline_id AS disciplineId, name, normalized_name AS normalizedName, active, sort_order AS sortOrder FROM topics${active} ORDER BY sort_order, name`),
      db.prepare(`SELECT id, topic_id AS parentId, name, normalized_name AS normalizedName, active, sort_order AS sortOrder FROM subtopics${active} ORDER BY sort_order, name`),
      db.prepare(`SELECT id, kind, name, normalized_name AS normalizedName, active, sort_order AS sortOrder FROM catalog_entities${active} ORDER BY kind, sort_order, name`),
      db.prepare("SELECT DISTINCT year FROM questions WHERE year IS NOT NULL ORDER BY year DESC"),
    ]);
    const all = catalogs.results ?? [];
    const byKind = (kind: string) => all.filter((entry) => String(entry.kind) === kind);
    return NextResponse.json({
      disciplines: disciplines.results ?? [],
      topics: topics.results ?? [],
      subtopics: subtopics.results ?? [],
      boards: byKind("board"),
      organizations: byKind("organization"),
      contests: byKind("contest"),
      roles: byKind("role"),
      difficulties: byKind("difficulty"),
      years: ((years.results ?? []) as Array<{year:number}>).map((row)=>Number(row.year)),
    });
  } catch (error) {
    console.error("meta_load_failed", error);
    return NextResponse.json({ error: "Não foi possível carregar as configurações do banco agora." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
    const body = (await request.json()) as { name?: unknown };
    const name = cleanEntityName(body.name);
    const normalized = normalizeEntityName(name);
    const slug = slugifyEntity(name);
    if (name.length < 2 || !slug) {
      return NextResponse.json({ error: "Informe um nome válido para a disciplina." }, { status: 400 });
    }
    const db = getD1();
    const existing = await db.prepare("SELECT id FROM disciplines WHERE normalized_name = ? OR slug = ? LIMIT 1").bind(normalized, slug).first();
    if (existing) return NextResponse.json({ error: "Já existe uma entidade cadastrada com este nome." }, { status: 409 });
    const discipline = await db.prepare(`
      INSERT INTO disciplines (name, slug, normalized_name, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      RETURNING id, name, slug, normalized_name AS normalizedName, active, sort_order AS sortOrder
    `).bind(name, slug, normalized).first();
    return NextResponse.json({ discipline }, { status: 201 });
  } catch (error) {
    console.error("discipline_create_failed", error);
    return NextResponse.json({ error: "Não foi possível criar a disciplina." }, { status: 500 });
  }
}
