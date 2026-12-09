type CandidateSelectionItem = {
  id: number;
  reviewState: string;
};

export function selectableCandidateIds(candidates: CandidateSelectionItem[]) {
  return candidates
    .filter((candidate) => candidate.reviewState === "Revisada")
    .map((candidate) => candidate.id);
}

export function preparableCandidateIds(candidates: CandidateSelectionItem[]) {
  return candidates.filter((candidate)=>["Pendente", "Revisada"].includes(candidate.reviewState)).map((candidate)=>candidate.id);
}

export function importSelectionState(
  candidates: CandidateSelectionItem[],
  selectedIds: number[],
  stage: "review" | "conference" = "conference",
) {
  const applicableIds = stage === "review" ? preparableCandidateIds(candidates) : selectableCandidateIds(candidates);
  const applicableSet = new Set(applicableIds);
  const selectedCount = new Set(
    selectedIds.filter((id) => applicableSet.has(id)),
  ).size;

  return {
    applicableIds,
    selectedCount,
    total: applicableIds.length,
    allSelected: applicableIds.length > 0 && selectedCount === applicableIds.length,
    someSelected: selectedCount > 0 && selectedCount < applicableIds.length,
  };
}

/** A refresh must never reselect something the user deliberately unchecked. */
export function reconcileImportSelection(previous: CandidateSelectionItem[], next: CandidateSelectionItem[], selectedIds: number[]) {
  const previouslyReady = new Set(selectableCandidateIds(previous));
  const selected = new Set(selectedIds);
  return selectableCandidateIds(next).filter((id) => selected.has(id) || !previouslyReady.has(id));
}

/** Once the conference has been reviewed, refreshes preserve deliberate exclusions. */
export function preserveConferenceSelection(next: CandidateSelectionItem[], selectedIds: number[]) {
  const ready = new Set(selectableCandidateIds(next));
  return selectedIds.filter((id) => ready.has(id));
}

/** Apply server changes without discarding edits made in other fields. */
export function mergeCandidateDraft<T extends object>(draft: T, previous: T, next: T): T {
  const merged = { ...draft };
  for (const key of Object.keys(next) as Array<keyof T>) {
    if (JSON.stringify(previous[key]) !== JSON.stringify(next[key])) merged[key] = next[key];
  }
  return merged;
}

export function mergeCandidateYearText(draft: string, previous: number | null | undefined, next: number | null | undefined) {
  return previous === next ? draft : next == null ? "" : String(next);
}
