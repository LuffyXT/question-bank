"use client";

import { useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { keepEscapeForSearch } from "@/components/filter-search-input";
import { SearchableSelect } from "@/components/searchable-select";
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
  const kindLabel = entity.kind === "topic" ? "assunto" : entity.kind === "subtopic" ? "subassunto" : "cadastro";

  function submit() {
    if (!canSave) return;
    onSave({ kind: entity.kind, id: entity.id, action: "update", name, active, sortOrder: order, ...(hierarchical ? { parentId: Number(parentId) } : {}) });
  }

  return <AlertDialog open onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
    <AlertDialogContent data-settings-dialog="" onEscapeKeyDown={keepEscapeForSearch}>
      <AlertDialogHeader>
        <AlertDialogTitle>Editar “{entity.name}”</AlertDialogTitle>
        <AlertDialogDescription>As alterações são aplicadas ao acervo de uma só vez, após a confirmação do servidor.</AlertDialogDescription>
      </AlertDialogHeader>
      <form className="settings-edit-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <div><Label htmlFor="settings-edit-name">Nome</Label><Input id="settings-edit-name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} autoFocus aria-invalid={!validName} />{!validName ? <p className="settings-edit-hint">Use pelo menos 2 caracteres.</p> : null}</div>
        {entity.kind === "topic" || entity.kind === "subtopic" ? <div><Label htmlFor="settings-edit-discipline">Disciplina</Label><SearchableSelect id="settings-edit-discipline" label="disciplina" value={disciplineId} items={disciplines} placeholder="Selecione a disciplina" disabled={busy} itemLabel={(entry) => `${entry.name}${entry.active ? "" : " (inativa)"}`} triggerProps={{ "aria-label": `Disciplina do ${kindLabel}` }} contentProps={{ "data-settings-select": "" }} onChange={(value) => { setDisciplineId(value); setTopicId(""); }} /></div> : null}
        {entity.kind === "subtopic" ? <div><Label htmlFor="settings-edit-topic">Assunto</Label><SearchableSelect key={`topic-${disciplineId}`} id="settings-edit-topic" label="assunto" value={topicId} items={topics} placeholder="Selecione o assunto" disabled={busy || !disciplineId} itemLabel={(entry) => `${entry.name}${entry.active ? "" : " (inativo)"}`} triggerProps={{ "aria-label": "Assunto do subassunto" }} contentProps={{ "data-settings-select": "" }} onChange={setTopicId} />{disciplineId && !topics.length ? <p className="settings-edit-hint">Esta disciplina não tem assuntos ativos.</p> : null}</div> : null}
        <div><Label htmlFor="settings-edit-status">Status</Label><Select value={active ? "active" : "inactive"} onValueChange={(value) => setActive(value === "active")} disabled={busy}><SelectTrigger id="settings-edit-status" aria-label="Status do cadastro"><SelectValue /></SelectTrigger><SelectContent data-settings-select=""><SelectItem value="active">Ativa</SelectItem><SelectItem value="inactive">Inativa</SelectItem></SelectContent></Select></div>
        <div><Label htmlFor="settings-edit-order">Ordem de exibição</Label><Input id="settings-edit-order" type="number" inputMode="numeric" min={0} max={MAX_SORT_ORDER} step={1} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} disabled={busy} aria-invalid={!validOrder} /><p className="settings-edit-hint">{validOrder ? "Menores aparecem primeiro; empates seguem a ordem alfabética." : `Informe um número inteiro entre 0 e ${MAX_SORT_ORDER}.`}</p></div>
        {parentChanged && parentId ? <p className="settings-delete-warning" role="note">{entity.kind === "topic"
          ? `Ao mover este assunto para outra disciplina, as questões dele, seus subassuntos e as candidatas de importação vinculadas passam para a nova disciplina, juntos e de uma só vez (${entity.relatedCount} vínculo(s)). Nenhuma questão será apagada.`
          : `Ao mover este subassunto para outro assunto, as questões e candidatas dele passam a usar o novo assunto e a disciplina correspondente, juntos e de uma só vez (${entity.relatedCount} vínculo(s)). Nenhuma questão será apagada.`}</p> : null}
        {error ? <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert> : null}
        <AlertDialogFooter className="flex-wrap"><AlertDialogCancel type="button" disabled={busy}>Cancelar</AlertDialogCancel><Button type="submit" disabled={!canSave}>{busy ? "Salvando…" : "Salvar alterações"}</Button></AlertDialogFooter>
      </form>
    </AlertDialogContent>
  </AlertDialog>;
}
