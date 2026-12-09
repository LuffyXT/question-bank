import { getD1 } from "./index";
import { normalizeEntityName } from "@/lib/entities";

// Legacy rows may predate normalized names. Never seed or delete user categories
// while loading pages: categories are managed exclusively in Configurações.
export async function ensureDefaultDisciplines() {
  const db = getD1();
  const [disciplineRows, topicRows] = await db.batch<{ id: number; name: string }>([
    db.prepare("SELECT id, name FROM disciplines WHERE normalized_name = ''"),
    db.prepare("SELECT id, name FROM topics WHERE normalized_name = ''"),
  ]);
  const normalizationWrites = [
    ...(disciplineRows.results ?? []).map((row) =>
      db.prepare("UPDATE disciplines SET normalized_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(normalizeEntityName(String(row.name)), Number(row.id)),
    ),
    ...(topicRows.results ?? []).map((row) =>
      db.prepare("UPDATE topics SET normalized_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(normalizeEntityName(String(row.name)), Number(row.id)),
    ),
  ];
  if (normalizationWrites.length) await db.batch(normalizationWrites);

}
