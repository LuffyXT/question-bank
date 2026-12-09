"use client";

import "./settings.css";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Check, CirclePower, GitMerge, Languages, Loader2, Moon, Pencil, Plus, Sun, Trash2 } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { PageHeading } from "@/components/shell/page-heading";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import { enumLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { BaseTextSettings } from "@/components/settings/base-text-settings";
import { SettingsSearch, SettingsSearchEmpty } from "@/components/settings/settings-search";
import { EntityEditDialog, type EntityEditPayload } from "@/components/settings/settings-entity-edit-dialog";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { filterBySearch, searchTerms } from "@/lib/settings-search";
import type { ManagedEntity } from "@/lib/types";
import type { DeletionImpact } from "@/lib/server/deletion";

type SettingsPayload = {
  entities: ManagedEntity[];
  temporaryImports: Array<{ id:number; originalName:string; status:string; candidateCount:number; importedAt:string; lastActivityAt:string; updatedAt?:string; confirmedCount:number }>;
  technicalLogCount: number;
  error?: string;
};

/** Tipo de cadastro e a chave do rótulo traduzido em t.catalog. */
const kinds = [
  ["discipline", "subjects"], ["topic", "topics"], ["subtopic", "subtopics"],
  ["board", "boards"], ["organization", "organizations"], ["contest", "contests"],
  ["role", "roles"], ["difficulty", "difficulties"],
] as const;

/** Abas do menu lateral: os cadastros acima e, por último, os textos-base definitivos. */
const BASE_TEXT_TAB = "base-text";
const tabs = [...kinds, [BASE_TEXT_TAB, "passages"]] as const;
/** Cadastros por requisição de exclusão em lote: cada um consome várias consultas (limite de 50 por invocação no D1 Free). */
const BULK_ENTITY_BATCH = 5;

export function SettingsPanel() {
  const { t, locale, setLocale, formatDateTime } = useI18n();
  const S = t.settings;
  const C = t.catalog;
  const { resolvedTheme, setTheme } = useTheme();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [kind, setKind] = useState<string>("discipline");
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [parentDisciplineId, setParentDisciplineId] = useState("");
  const [mergeTargets, setMergeTargets] = useState<Record<number,string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleteEntity, setDeleteEntity] = useState<ManagedEntity|null>(null);
  const [deleteImpact, setDeleteImpact] = useState<DeletionImpact|null>(null);
  const [deleteFinalStep, setDeleteFinalStep] = useState(false);
  const [selectedIds,setSelectedIds]=useState<number[]>([]);
  const [bulkFailures,setBulkFailures]=useState<Array<{id:number;reason:string}>>([]);
  const [query,setQuery]=useState("");
  const [editEntity,setEditEntity]=useState<ManagedEntity|null>(null);
  const [bulkOpen,setBulkOpen]=useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/settings/entities", { cache: "no-store" });
    const payload = await response.json() as SettingsPayload;
    if (!response.ok) throw new Error(payload.error || S.loadFailed);
    setData(payload);
  }, [S]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason) => setError(reason.message));
  }, [load]);

  const selected = useMemo(() => data?.entities.filter((entry) => entry.kind === kind) ?? [], [data, kind]);
  const visible = useMemo(() => filterBySearch(selected, query, (entry) => [entry.name, entry.parentName]), [selected, query]);
  const searching = searchTerms(query).length > 0;
  const isBaseTextTab = kind === BASE_TEXT_TAB;
  const tabKey = tabs.find(([value])=>value===kind)?.[1];
  const tabLabel = tabKey ? C[tabKey] : "";
  const bulkInUse = selected.filter((entry)=>selectedIds.includes(entry.id)&&entry.relatedCount>0);
  const deleteQuestionCount = deleteImpact?.dependencies.find((entry)=>entry.label==="Questões"||entry.label==="Questions")?.count ?? 0;
  const activeDisciplines = useMemo(() => (data?.entities ?? []).filter((entry) => entry.kind === "discipline" && entry.active), [data]);
  const parents = useMemo(() => {
    if (!data) return [];
    if (kind === "topic") return data.entities.filter((entry) => entry.kind === "discipline" && entry.active);
    if (kind === "subtopic") return data.entities.filter((entry) => entry.kind === "topic" && entry.active && String(entry.parentId)===parentDisciplineId);
    return [];
  }, [data, kind, parentDisciplineId]);

  async function request(method: string, body?: Record<string, unknown>, query = "") {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/settings/entities${query}`, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(payload.error || S.actionFailed);
      await load();
      window.dispatchEvent(new Event("bank-meta-changed"));
      toast.success(payload.message || S.updated);
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : S.actionFailed); return false; }
    finally { setBusy(false); }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (await request("POST", { kind, name, parentId: Number(parentId) || undefined })) setName("");
  }

  function openEdit(entity: ManagedEntity) {
    setError("");
    setEditEntity(entity);
  }

  async function saveEdit(payload: EntityEditPayload) {
    if (await request("PATCH", payload)) setEditEntity(null);
  }

  async function merge(entity: ManagedEntity) {
    const targetId = Number(mergeTargets[entity.id] || 0);
    const target = selected.find((entry) => entry.id === targetId);
    if (!target) return setError(S.chooseMergeTarget);
    if (!window.confirm(S.confirmMerge(entity.name, target.name, entity.relatedCount))) return;
    await request("PATCH", { kind: entity.kind, id: entity.id, action: "merge", targetId });
  }

  async function inspectDelete(entity:ManagedEntity){
    setDeleteEntity(entity);setDeleteImpact(null);setDeleteFinalStep(false);setBusy(true);
    try{const response=await fetch(`/api/settings/entities?impact=1&kind=${entity.kind}&id=${entity.id}`,{cache:"no-store"});const payload=await response.json() as {impact?:DeletionImpact;error?:string};if(!response.ok||!payload.impact)throw new Error(payload.error||S.impactFailed);setDeleteImpact(payload.impact);}
    catch(reason){setError(reason instanceof Error?reason.message:S.impactFailed);setDeleteEntity(null);}
    finally{setBusy(false);}
  }

  async function confirmDelete(){
    if(!deleteEntity||!deleteImpact)return;
    const success=await request("DELETE",undefined,`?kind=${deleteEntity.kind}&id=${deleteEntity.id}${deleteImpact.requiresPermanent?"&permanent=1":""}`);
    if(success){const removedId=deleteEntity.id;setDeleteEntity(null);setDeleteImpact(null);setSelectedIds((ids)=>ids.filter((id)=>id!==removedId));setBulkFailures((items)=>items.filter((item)=>item.id!==removedId));}
  }

  async function deleteSelected(){
    if(!selectedIds.length||busy)return;
    setBusy(true);setError("");setBulkFailures([]);
    try{
      let affected=0,unlinked=0;
      const failed:Array<{id:number;reason:string}>=[];
      for(let index=0;index<selectedIds.length;index+=BULK_ENTITY_BATCH){
        const response=await fetch("/api/settings/entities/bulk",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind,ids:selectedIds.slice(index,index+BULK_ENTITY_BATCH)})});
        const payload=await response.json() as {error?:string;affected?:number;unlinkedQuestions?:number;results?:Array<{id:number;ok:boolean;reason?:string}>};
        if(!response.ok){failed.push(...selectedIds.slice(index).map((id)=>({id,reason:payload.error||S.bulkFailed})));break;}
        affected+=payload.affected??0;unlinked+=payload.unlinkedQuestions??0;
        failed.push(...(payload.results??[]).filter((item)=>!item.ok).map((item)=>({id:item.id,reason:item.reason||S.blocked})));
      }
      setBulkFailures(failed);setSelectedIds(failed.map((item)=>item.id));
      if(affected){await load();window.dispatchEvent(new Event("bank-meta-changed"));}
      toast.info(S.bulkSummary(affected, failed.length, unlinked));
    }catch(reason){setError(reason instanceof Error?reason.message:S.bulkFailed);}
    finally{setBusy(false);setBulkOpen(false);}
  }

  async function cleanupImport(id: number) {
    if (!window.confirm(S.confirmCleanup)) return;
    setBusy(true);
    try {
      const response = await fetch("/api/maintenance", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({action:"cleanup-import", importId:id}) });
      const payload = await response.json() as {error?:string;message?:string};
      if (!response.ok) throw new Error(payload.error);
      await load(); toast.success(payload.message);
    } catch (reason) { setError(reason instanceof Error ? reason.message : S.cleanupFailed); }
    finally { setBusy(false); }
  }

  if (!data && error) return <div data-settings=""><SettingsPageHeading /><Alert variant="destructive" role="alert"><AlertTitle>{S.unavailable}</AlertTitle><AlertDescription>{error}</AlertDescription><Button className="mt-3" variant="outline" onClick={()=>void load().catch((reason)=>setError(reason.message))}>{S.retry}</Button></Alert></div>;
  if (!data) return <div data-settings=""><SettingsPageHeading /><div className="settings-loading"><p role="status">{S.loading}</p><Skeleton className="settings-skeleton" aria-hidden="true" /></div></div>;

  return <div data-settings="">
    <SettingsPageHeading />
    {error ? <Alert variant="destructive" className="settings-error" role="alert"><AlertTitle>{S.actionFailed.replace(/\.$/, "")}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
    {busy ? <div className="settings-status" role="status"><Loader2 aria-hidden="true" className="size-4 animate-spin"/> {S.processing}</div>:null}

    <section className="settings-appearance" aria-labelledby="settings-appearance-title">
      <header className="settings-heading"><h2 id="settings-appearance-title">{S.appearance}</h2><p id="settings-theme-description">{S.themeHint}</p></header>
      <div className="settings-theme-controls" role="group" aria-label={S.themeGroup} aria-describedby="settings-theme-description">
        <Button type="button" aria-pressed={resolvedTheme === "light"} variant={resolvedTheme === "light" ? "secondary" : "outline"} onClick={() => setTheme("light")}><Sun aria-hidden="true" /> {S.light}</Button>
        <Button type="button" aria-pressed={resolvedTheme === "dark"} variant={resolvedTheme === "dark" ? "secondary" : "outline"} onClick={() => setTheme("dark")}><Moon aria-hidden="true" /> {S.dark}</Button>
      </div>
      <div className="settings-language">
        <h3 id="settings-language-title">{S.languageTitle}</h3><p id="settings-language-description">{S.languageHint}</p>
        <div className="settings-theme-controls" role="group" aria-labelledby="settings-language-title" aria-describedby="settings-language-description" data-settings-language="">
          {LOCALES.map((option: Locale) => <Button key={option} type="button" lang={option} aria-label={S.languageGroup + ": " + (option === "en" ? t.language.english : t.language.portuguese)} aria-pressed={locale === option} variant={locale === option ? "secondary" : "outline"} onClick={() => { if (locale !== option && !setLocale(option)) toast.warning(t.language.notSaved); }}><Languages aria-hidden="true" /> {option === "en" ? t.language.english : t.language.portuguese}</Button>)}
        </div>
      </div>
    </section>

    <section className="settings-organization" aria-labelledby="settings-organization-title">
      <header className="settings-heading"><h2 id="settings-organization-title">{S.organization}</h2><p>{S.organizationHint}</p></header>
      <div className="settings-workspace">
        <nav className="settings-kinds" aria-label={S.kindsNav}>
          {tabs.map(([value,label]) => <Button key={value} aria-pressed={kind===value} variant={kind===value?"secondary":"ghost"} onClick={()=>{setKind(value);setQuery("");setParentId("");setParentDisciplineId("");setSelectedIds([]);setBulkFailures([]);}}>{C[label]}</Button>)}
        </nav>
        <div className="settings-catalog">
          <h3>{tabLabel}</h3>
          {isBaseTextTab ? <SettingsSearch query={query} onQueryChange={setQuery} label={tabLabel} placeholder={S.searchPassages} /> : <>
          <form onSubmit={create} className="settings-create" aria-describedby="settings-create-description">
            <p id="settings-create-description">{S.createHint}</p>
            <div><Label htmlFor="entity-name">{S.name}</Label><Input id="entity-name" value={name} onChange={(e)=>setName(e.target.value)} placeholder={S.namePlaceholder} /></div>
            {kind==="subtopic"?<div><Label htmlFor="settings-parent-discipline">{S.subject}</Label><SearchableSelect id="settings-parent-discipline" label={C.subjectNoun} value={parentDisciplineId} items={activeDisciplines} placeholder={S.selectSubject} triggerProps={{"aria-label":S.subtopicSubject}} contentProps={{"data-settings-select":""}} onChange={(value)=>{setParentDisciplineId(value);setParentId("");}}/></div>:null}
            {(kind==="topic"||kind==="subtopic") ? <div><Label htmlFor="settings-parent">{kind==="topic"?S.subject:S.topic}</Label><SearchableSelect key={`${kind}-${parentDisciplineId}`} id="settings-parent" label={kind==="topic"?C.subjectNoun:C.topicNoun} value={parentId} items={parents} disabled={kind==="subtopic"&&!parentDisciplineId} triggerProps={{"aria-label":kind==="topic"?S.topicSubject:S.subtopicTopic}} contentProps={{"data-settings-select":""}} onChange={setParentId}/></div> : <div className="settings-parent-placeholder" />}
            <Button type="submit" disabled={busy || !name.trim() || ((kind==="topic"||kind==="subtopic")&&!parentId)}><Plus aria-hidden="true" /> {S.create}</Button>
          </form>
          {<SettingsSearch query={query} onQueryChange={setQuery} label={tabLabel} placeholder={kind==="topic"?S.searchTopics:kind==="subtopic"?S.searchSubtopics:S.searchName} summary={searching&&selected.length?S.searchSummary(visible.length, selected.length):undefined} />}
          {visible.length?<div className="settings-selection"><label className="settings-checkbox-target" htmlFor="settings-select-all"><Checkbox id="settings-select-all" aria-label={S.selectAllVisibleLabel} checked={visible.every((item)=>selectedIds.includes(item.id))?true:visible.some((item)=>selectedIds.includes(item.id))?"indeterminate":false} onCheckedChange={(checked)=>setSelectedIds((ids)=>checked===true?[...new Set([...ids,...visible.map((item)=>item.id)])]:ids.filter((id)=>!visible.some((item)=>item.id===id)))}/>{S.selectAllVisible}</label>{selectedIds.length?<><strong>{S.selectedCount(selectedIds.length)}</strong><Button size="sm" variant="outline" disabled={busy} onClick={()=>setBulkOpen(true)}><Trash2 aria-hidden="true"/> {S.deleteSelected}</Button><Button size="sm" variant="ghost" onClick={()=>setSelectedIds([])}>{S.deselect}</Button></>:null}</div>:null}
          {bulkFailures.length?<Alert variant="destructive" className="settings-error" role="alert"><AlertTitle>{S.preserved(bulkFailures.length)}</AlertTitle><AlertDescription><ul>{bulkFailures.map((item)=><li key={item.id}>{selected.find((entry)=>entry.id===item.id)?.name||`#${item.id}`}: {item.reason}</li>)}</ul></AlertDescription></Alert>:null}
          {!selected.length?<p className="settings-empty">{S.emptyCategory}</p>:!visible.length?<SettingsSearchEmpty query={query} onClear={()=>setQuery("")} />:null}
          <div className="settings-entities">{visible.map((entity)=><article key={entity.id} className="settings-entity" data-entity-id={entity.id} data-entity-kind={entity.kind} aria-labelledby={`settings-entity-${kind}-${entity.id}`}>
            <div className="settings-entity-heading"><label className="settings-checkbox-target" htmlFor={`settings-check-${kind}-${entity.id}`}><Checkbox id={`settings-check-${kind}-${entity.id}`} aria-label={S.selectEntry(entity.name)} checked={selectedIds.includes(entity.id)} onCheckedChange={(checked)=>setSelectedIds((ids)=>checked===true?[...new Set([...ids,entity.id])]:ids.filter((id)=>id!==entity.id))}/><span className="sr-only">{entity.name}</span></label><div className="settings-entity-identity"><h4 id={`settings-entity-${kind}-${entity.id}`}>{entity.name}</h4><span className="settings-entity-state">{entity.active?S.active:S.inactive}</span>{entity.parentName?<p>{entity.parentName}</p>:null}</div></div>
            <div className="settings-entity-actions">
              <Button size="sm" variant="outline" aria-label={S.editEntry(entity.name)} onClick={()=>openEdit(entity)} disabled={busy}><Pencil aria-hidden="true" /> {S.edit}</Button>
              <Button size="sm" variant="outline" aria-label={S.toggleEntry(Boolean(entity.active), entity.name)} onClick={()=>request("PATCH",{kind:entity.kind,id:entity.id,action:"toggle",active:!entity.active})} disabled={busy}><CirclePower aria-hidden="true" /> {entity.active?S.deactivate:S.activate}</Button>
              <Button size="sm" variant="ghost" aria-label={S.deleteEntry(entity.name)} className="settings-danger" onClick={()=>void inspectDelete(entity)} disabled={busy}><Trash2 aria-hidden="true" /> {S.delete}</Button>
            </div>
            {selected.length>1 ? <details className="settings-merge"><summary>{S.mergeSummary}</summary><div><GitMerge className="size-4 text-muted-foreground" aria-hidden="true"/><SearchableSelect id={`settings-merge-${entity.id}`} label={S.mergeNoun} value={mergeTargets[entity.id]||""} items={selected.filter((entry)=>entry.id!==entity.id)} placeholder={S.mergeInto} fields={(entry)=>[entry.name,entry.parentName]} itemLabel={(entry)=>entry.parentName?`${entry.name} · ${entry.parentName}`:entry.name} searchPlaceholder={S.mergeSearch} triggerProps={{"aria-label":S.mergeTarget(entity.name)}} contentProps={{"data-settings-select":""}} onChange={(value)=>setMergeTargets((current)=>({...current,[entity.id]:value}))}/><Button size="sm" variant="secondary" onClick={()=>merge(entity)} disabled={busy||!mergeTargets[entity.id]}><Check aria-hidden="true" /> {S.confirmMergeButton}</Button></div></details>:null}
          </article>)}</div>
          </>}
          {/* Sempre montado (oculto fora da aba) para preservar rascunhos ao alternar entre as abas. */}
          <div className="settings-base" hidden={!isBaseTextTab}><BaseTextSettings query={isBaseTextTab?query:""} onClearQuery={()=>setQuery("")} /></div>
        </div>
      </div>
    </section>

    <section className="settings-temporary" aria-labelledby="settings-temporary-title">
      <header className="settings-heading"><h2 id="settings-temporary-title">{S.temporary}</h2><p>{S.temporaryHint}</p></header>
      <div>{data.temporaryImports.length ? data.temporaryImports.map((item)=><article key={item.id} className="settings-import"><div><h3>{item.originalName}</h3><p>{S.importDetail(enumLabel(t, "importStatus", item.status), item.candidateCount, formatDateTime(item.lastActivityAt || item.updatedAt))}</p></div><Button variant="outline" onClick={()=>cleanupImport(item.id)} disabled={busy}><Trash2 aria-hidden="true" /> {S.cleanupImport}</Button></article>) : <p className="settings-empty">{S.noTemporary}</p>}</div>
    </section>
    <section className="settings-maintenance" aria-labelledby="settings-maintenance-title"><header className="settings-heading"><h2 id="settings-maintenance-title">{S.maintenance}</h2><p>{S.maintenanceHint(data.technicalLogCount)}</p></header><Button variant="outline" onClick={()=>{if(window.confirm(S.confirmLogs)) void fetch("/api/maintenance",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"clear-logs"})}).then(async(r)=>{const p=await r.json() as { error?: string; message?: string };if(!r.ok)throw new Error(p.error);await load();toast.success(p.message);}).catch((e)=>setError(e.message));}}><Trash2 aria-hidden="true" /> {S.clearLogs}</Button></section>

    {editEntity&&data?<EntityEditDialog key={editEntity.id} entity={editEntity} entities={data.entities} busy={busy} error={error} onCancel={()=>{setEditEntity(null);setError("");}} onSave={(payload)=>void saveEdit(payload)} />:null}
    <AlertDialog open={bulkOpen} onOpenChange={(open)=>{if(!open&&!busy)setBulkOpen(false);}}><AlertDialogContent data-settings-dialog=""><AlertDialogHeader><AlertDialogTitle>{S.bulkTitle(selectedIds.length)}</AlertDialogTitle><AlertDialogDescription>{kind==="discipline"?S.bulkSubjects:S.bulkOthers}</AlertDialogDescription></AlertDialogHeader>
    {bulkInUse.length?<p className={kind==="discipline"?"settings-delete-note":"settings-delete-warning"} role="note">{kind==="discipline"
      ?S.bulkSubjectsInUse(bulkInUse.length)
      :S.bulkInUse(bulkInUse.length, bulkInUse.reduce((total,entry)=>total+entry.relatedCount,0), kind==="topic")}</p>:null}
    <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>{S.cancel}</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event)=>{event.preventDefault();void deleteSelected();}} className="bg-[var(--error)] text-[var(--error-bg)]">{busy?S.deleting:S.deleteSelected}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!deleteEntity} onOpenChange={(open)=>{if(!open&&!busy){setDeleteEntity(null);setDeleteImpact(null);}}}><AlertDialogContent data-settings-dialog=""><AlertDialogHeader><AlertDialogTitle>{deleteFinalStep?S.confirmPermanentTitle:S.deleteTitle(deleteEntity?.name ?? "")}</AlertDialogTitle><AlertDialogDescription>{deleteFinalStep?S.permanentBody:!deleteImpact?S.checkingRelations:S.reviewImpact}</AlertDialogDescription></AlertDialogHeader>
    {!deleteFinalStep&&deleteImpact?.dependencies.length?<ul className="settings-dependencies">{deleteImpact.dependencies.map((entry)=><li key={entry.label}><strong>{entry.count} {entry.label.toLowerCase()}</strong><span>{entry.consequence}</span></li>)}</ul>:null}
    {deleteImpact&&!deleteImpact.preservesQuestions&&deleteQuestionCount?<p className="settings-delete-warning" role="note">{S.requiredSubject(deleteQuestionCount)}<strong>{S.permanentlyDeleted}</strong>{S.requiredSubjectTail}</p>:null}
    {!deleteFinalStep&&deleteImpact?.preservesQuestions&&deleteImpact.dependencies.length?<p className="settings-delete-note">{S.noQuestionDeleted}</p>:null}
    <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>{S.cancel}</AlertDialogCancel>{!deleteFinalStep&&deleteEntity?.active?<Button variant="outline" disabled={busy} onClick={async()=>{if(await request("PATCH",{kind:deleteEntity.kind,id:deleteEntity.id,action:"toggle",active:false}))setDeleteEntity(null);}}>{S.deactivate}</Button>:null}{!deleteFinalStep&&selected.length>1?<Button variant="outline" onClick={()=>{setDeleteEntity(null);toast.info(S.mergeHint);}}>{S.merge}</Button>:null}<AlertDialogAction disabled={busy||!deleteImpact} onClick={(event)=>{event.preventDefault();if(deleteImpact?.requiresPermanent&&!deleteFinalStep)setDeleteFinalStep(true);else void confirmDelete();}} className="bg-[var(--error)] text-[var(--error-bg)]">{deleteImpact?.requiresPermanent&&!deleteFinalStep?S.continue:S.deletePermanently}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function SettingsPageHeading(){const { t } = useI18n();return <PageHeading eyebrow={t.settings.eyebrow} title={t.settings.title} description={t.settings.description} />;}
