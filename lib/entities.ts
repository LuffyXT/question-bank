export const catalogKinds = [
  "board",
  "organization",
  "contest",
  "role",
  "difficulty",
] as const;

export type CatalogKind = (typeof catalogKinds)[number];
export type EntityKind = "discipline" | "topic" | "subtopic" | CatalogKind;

export const entityLabels: Record<EntityKind, string> = {
  discipline: "Disciplina",
  topic: "Assunto",
  subtopic: "Subassunto",
  board: "Banca",
  organization: "Órgão",
  contest: "Concurso",
  role: "Cargo",
  difficulty: "Dificuldade",
};

export function normalizeEntityName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
}

export function cleanEntityName(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function slugifyEntity(value: string) {
  return normalizeEntityName(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function isCatalogKind(value: string): value is CatalogKind {
  return (catalogKinds as readonly string[]).includes(value);
}
