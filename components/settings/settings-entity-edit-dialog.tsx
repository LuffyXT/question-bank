"use client";

import { useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { keepEscapeForSearch } from "@/components/shared/filter-search-input";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { useI18n } from "@/components/providers/i18n-provider";
import type { ManagedEntity } from "@/lib/types";

export type EntityEditPayload = { kind: string; id: number; action: "update"; name: string; active: boolean; sortOrder: number; parentId?: number };

const MAX_SORT_ORDER = 100_000;

type Props = {
  entity: ManagedEntity;
  entities: ManagedEntity[];
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (payload: EntityEditPayload) => void;
};

/**
 * Diálogo de edição completa de um cadastro de Organização do banco: nome, status, ordem de exibição e,
 * para Assuntos e Subassuntos, o pai. O componente é remontado a cada abertura (key no pai).
 */
export function EntityEditDialog({ entity, entities, busy, error, onCancel, onSave }: Props) {
  const { t } = useI18n();
  const E = t.entityEdit;
  const hierarchical = entity.kind === "topic" || entity.kind === "subtopic";
  const topicOf = (topicId: number | null | undefined) => entities.find((entry) => entry.kind === "topic" && entry.id === topicId);
  const initialDiscipline = entity.kind === "topic" ? String(entity.parentId ?? "") : entity.kind === "subtopic" ? String(topicOf(entity.parentId)?.parentId ?? "") : "";
  const [name, setName] = useState(entity.name);
  const [active, setActive] = useState(Boolean(entity.active));
  const [sortOrder, setSortOrder] = useState(String(entity.sortOrder ?? 0));
  const [disciplineId, setDisciplineId] = useState(initialDiscipline);
  const [topicId, setTopicId] = useState(entity.kind === "subtopic" ? String(entity.parentId ?? "") : "");

  // Só pais ativos podem receber cadastros, mas o pai atual continua listado mesmo se estiver inativo.
  const disciplines = useMemo(() => entities.filter((entry) => entry.kind === "discipline" && (entry.active || String(entry.id) === initialDiscipline)), [entities, initialDiscipline]);
  const topics = useMemo(() => entities.filter((entry) => entry.kind === "topic" && String(entry.parentId) === disciplineId && (entry.active || entry.id === entity.parentId)), [entities, disciplineId, entity.parentId]);

  const parentId = entity.kind === "topic" ? disciplineId : entity.kind === "subtopic" ? topicId : "";
  const parentChanged = hierarchical && parentId !== String(entity.parentId ?? "");
  const order = Number(sortOrder);
  const validOrder = sortOrder.trim() !== "" && Number.isSafeInteger(order) && order >= 0 && order <= MAX_SORT_ORDER;
  const validName = name.trim().length >= 2;
  const changed = name.trim() !== entity.name || active !== Boolean(entity.active) || order !== Number(entity.sortOrder ?? 0) || parentChanged;
  const canSave = !busy && validName && validOrder && (!hierarchical || !!parentId) && changed;
  const kindLabel = entity.kind === "topic" ? E.kindTopic : entity.kind === "subtopic" ? E.kindSubtopic : E.kindEntry;

  function submit() {
    if (!canSave) return;
    onSave({ kind: entity.kind, id: entity.id, action: "update", name, active, sortOrder: order, ...(hierarchical ? { parentId: Number(parentId) } : {}) });
  }

  return <AlertDialog open onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
    <AlertDialogContent data-settings-dialog="" onEscapeKeyDown={keepEscapeForSearch}>
      <AlertDialogHeader>
        <AlertDialogTitle>{E.title(entity.name)}</AlertDialogTitle>
        <AlertDialogDescription>{E.description}</AlertDialogDescription>
      </AlertDialogHeader>
      <form className="settings-edit-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <div><Label htmlFor="settings-edit-name">{E.name}</Label><Input id="settings-edit-name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} autoFocus aria-invalid={!validName} />{!validName ? <p className="settings-edit-hint">{E.nameHint}</p> : null}</div>
        {entity.kind === "topic" || entity.kind === "subtopic" ? <div><Label htmlFor="settings-edit-discipline">{E.subject}</Label><SearchableSelect id="settings-edit-discipline" label={t.catalog.subjectNoun} value={disciplineId} items={disciplines} placeholder={E.selectSubject} disabled={busy} itemLabel={(entry) => `${entry.name}${entry.active ? "" : E.inactiveSubject}`} triggerProps={{ "aria-label": E.subjectOf(kindLabel) }} contentProps={{ "data-settings-select": "" }} onChange={(value) => { setDisciplineId(value); setTopicId(""); }} /></div> : null}
        {entity.kind === "subtopic" ? <div><Label htmlFor="settings-edit-topic">{E.topic}</Label><SearchableSelect key={`topic-${disciplineId}`} id="settings-edit-topic" label={t.catalog.topicNoun} value={topicId} items={topics} placeholder={E.selectTopic} disabled={busy || !disciplineId} itemLabel={(entry) => `${entry.name}${entry.active ? "" : E.inactiveTopic}`} triggerProps={{ "aria-label": E.subtopicTopic }} contentProps={{ "data-settings-select": "" }} onChange={setTopicId} />{disciplineId && !topics.length ? <p className="settings-edit-hint">{E.noActiveTopics}</p> : null}</div> : null}
        <div><Label htmlFor="settings-edit-status">{E.status}</Label><Select value={active ? "active" : "inactive"} onValueChange={(value) => setActive(value === "active")} disabled={busy}><SelectTrigger id="settings-edit-status" aria-label={E.statusLabel}><SelectValue /></SelectTrigger><SelectContent data-settings-select=""><SelectItem value="active">{E.active}</SelectItem><SelectItem value="inactive">{E.inactive}</SelectItem></SelectContent></Select></div>
        <div><Label htmlFor="settings-edit-order">{E.order}</Label><Input id="settings-edit-order" type="number" inputMode="numeric" min={0} max={MAX_SORT_ORDER} step={1} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} disabled={busy} aria-invalid={!validOrder} /><p className="settings-edit-hint">{validOrder ? E.orderHint : E.orderInvalid(MAX_SORT_ORDER)}</p></div>
        {parentChanged && parentId ? <p className="settings-delete-warning" role="note">{entity.kind === "topic"
          ? E.moveTopic(entity.relatedCount)
          : E.moveSubtopic(entity.relatedCount)}</p> : null}
        {error ? <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert> : null}
        <AlertDialogFooter className="flex-wrap"><AlertDialogCancel type="button" disabled={busy}>{E.cancel}</AlertDialogCancel><Button type="submit" disabled={!canSave}>{busy ? E.saving : E.save}</Button></AlertDialogFooter>
      </form>
    </AlertDialogContent>
  </AlertDialog>;
}
