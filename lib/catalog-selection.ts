export type CatalogEntry = { id: number; name: string; active?: boolean; parentId?: number | null; disciplineId?: number };

export function childrenForDiscipline<T extends CatalogEntry>(items: T[], disciplineIds: number[]) {
  return items.filter((item) => !disciplineIds.length || disciplineIds.includes(Number(item.disciplineId)));
}

export function childrenForTopic<T extends CatalogEntry>(items: T[], topicIds: number[]) {
  return items.filter((item) => topicIds.includes(Number(item.parentId)));
}

export function keepValidIds(ids: number[], available: Array<{ id: number }>) {
  const allowed = new Set(available.map((item) => item.id));
  return ids.filter((id) => allowed.has(id));
}

export function addMultiFilter(params: URLSearchParams, key: string, ids: number[]) {
  if (ids.length) params.set(key, ids.join(","));
}
