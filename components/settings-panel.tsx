"use client";

import "./settings.css";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Check, CirclePower, GitMerge, Loader2, Moon, Pencil, Plus, Sun, Trash2 } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { PageHeading } from "@/components/page-heading";
import { BaseTextSettings } from "@/components/base-text-settings";
import { SettingsSearch, SettingsSearchEmpty } from "@/components/settings-search";
import { EntityEditDialog, type EntityEditPayload } from "@/components/settings-entity-edit-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { filterBySearch, searchTerms } from "@/lib/settings-search";
import type { ManagedEntity } from "@/lib/types";
import type { DeletionImpact } from "@/lib/server/deletion";

type SettingsPayload = {
  entities: ManagedEntity[];
  temporaryImports: Array<{ id:number; originalName:string; status:string; candidateCount:number; importedAt:string; lastActivityAt:string; confirmedCount:number }>;
  technicalLogCount: number;
  error?: string;
};

const kinds = [
  ["discipline", "Disciplinas"], ["topic", "Assuntos"], ["subtopic", "Subassuntos"],
  ["board", "Bancas"], ["organization", "Órgãos"], ["contest", "Concursos"],
  ["role", "Cargos"], ["difficulty", "Dificuldades"],
] as const;

/** Abas do menu lateral: os cadastros acima e, por último, os textos-base definitivos. */
const BASE_TEXT_TAB = "base-text";
const tabs = [...kinds, [BASE_TEXT_TAB, "Textos-base"]] as const;
/** Cadastros por requisição de exclusão em lote: cada um consome várias consultas (limite de 50 por invocação no D1 Free). */
const BULK_ENTITY_BATCH = 5;

export function SettingsPanel() {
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
    if (!response.ok) throw new Error(payload.error || "Não foi possível carregar as configurações.");
    setData(payload);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason) => setError(reason.message));
  }, [load]);

  const selected = useMemo(() => data?.entities.filter((entry) => entry.kind === kind) ?? [], [data, kind]);
  const visible = useMemo(() => filterBySearch(selected, query, (entry) => [entry.name, entry.parentName]), [selected, query]);
  const searching = searchTerms(query).length > 0;
  const isBaseTextTab = kind === BASE_TEXT_TAB;
  const tabLabel = tabs.find(([value])=>value===kind)?.[1] ?? "";
  const bulkInUse = selected.filter((entry)=>selectedIds.includes(entry.id)&&entry.relatedCount>0);
  const deleteQuestionCount = deleteImpact?.dependencies.find((entry)=>entry.label==="Questões")?.count ?? 0;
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
      if (!response.ok) throw new Error(payload.error || "Ação não concluída.");
      await load();
      window.dispatchEvent(new Event("bank-meta-changed"));
      toast.success(payload.message || "Configuração atualizada.");
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Ação não concluída."); return false; }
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
    if (!target) return setError("Escolha a entidade de destino para mesclar.");
    if (!window.confirm(`Mesclar “${entity.name}” em “${target.name}”? ${entity.relatedCount} relacionamento(s) serão reatribuídos e o histórico será preservado.`)) return;
    await request("PATCH", { kind: entity.kind, id: entity.id, action: "merge", targetId });
  }

  async function inspectDelete(entity:ManagedEntity){
    setDeleteEntity(entity);setDeleteImpact(null);setDeleteFinalStep(false);setBusy(true);
    try{const response=await fetch(`/api/settings/entities?impact=1&kind=${entity.kind}&id=${entity.id}`,{cache:"no-store"});const payload=await response.json() as {impact?:DeletionImpact;error?:string};if(!response.ok||!payload.impact)throw new Error(payload.error||"Não foi possível consultar os relacionamentos.");setDeleteImpact(payload.impact);}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível consultar os relacionamentos.");setDeleteEntity(null);}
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
        if(!response.ok){failed.push(...selectedIds.slice(index).map((id)=>({id,reason:payload.error||"Exclusão não concluída."})));break;}
        affected+=payload.affected??0;unlinked+=payload.unlinkedQuestions??0;
        failed.push(...(payload.results??[]).filter((item)=>!item.ok).map((item)=>({id:item.id,reason:item.reason||"Bloqueado."})));
      }
      setBulkFailures(failed);setSelectedIds(failed.map((item)=>item.id));
      if(affected){await load();window.dispatchEvent(new Event("bank-meta-changed"));}
      toast.info(`${affected} cadastro(s) excluído(s); ${failed.length} bloqueado(s)${unlinked?`; ${unlinked} questão(ões) desvinculada(s), nenhuma apagada`:""}.`);
    }catch(reason){setError(reason instanceof Error?reason.message:"Exclusão não concluída.");}
    finally{setBusy(false);setBulkOpen(false);}
  }

  async function cleanupImport(id: number) {
    if (!window.confirm("Remover somente esta importação pendente e seus candidatos? Questões efetivadas não serão apagadas.")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/maintenance", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({action:"cleanup-import", importId:id}) });
      const payload = await response.json() as {error?:string;message?:string};
      if (!response.ok) throw new Error(payload.error);
      await load(); toast.success(payload.message);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Limpeza não concluída."); }
    finally { setBusy(false); }
  }

  if (!data && error) return <div data-settings=""><SettingsPageHeading /><Alert variant="destructive" role="alert"><AlertTitle>Configurações indisponíveis</AlertTitle><AlertDescription>{error}</AlertDescription><Button className="mt-3" variant="outline" onClick={()=>void load().catch((reason)=>setError(reason.message))}>Tentar novamente</Button></Alert></div>;
  if (!data) return <div data-settings=""><SettingsPageHeading /><div className="settings-loading"><p role="status">Carregando configurações…</p><Skeleton className="settings-skeleton" aria-hidden="true" /></div></div>;

  return <div data-settings="">
    <SettingsPageHeading />
    {error ? <Alert variant="destructive" className="settings-error" role="alert"><AlertTitle>Ação não concluída</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
    {busy ? <div className="settings-status" role="status"><Loader2 aria-hidden="true" className="size-4 animate-spin"/> Processando solicitação…</div>:null}

    <section className="settings-appearance" aria-labelledby="settings-appearance-title">
      <header className="settings-heading"><h2 id="settings-appearance-title">Aparência</h2><p id="settings-theme-description">O tema muda imediatamente. Quando o armazenamento local está disponível, a escolha é mantida neste navegador.</p></header>
      <div className="settings-theme-controls" role="group" aria-label="Tema da interface" aria-describedby="settings-theme-description">
        <Button type="button" aria-pressed={resolvedTheme === "light"} variant={resolvedTheme === "light" ? "secondary" : "outline"} onClick={() => setTheme("light")}><Sun aria-hidden="true" /> Tema claro</Button>
        <Button type="button" aria-pressed={resolvedTheme === "dark"} variant={resolvedTheme === "dark" ? "secondary" : "outline"} onClick={() => setTheme("dark")}><Moon aria-hidden="true" /> Tema escuro</Button>
      </div>
    </section>

    <section className="settings-organization" aria-labelledby="settings-organization-title">
      <header className="settings-heading"><h2 id="settings-organization-title">Organização do banco</h2><p>Gerencie os cadastros e os textos-base usados pelas questões. Use a busca de cada aba para filtrar a listagem. As ações de criar, renomear, ativar, mesclar e excluir são aplicadas ao acervo após a confirmação do servidor.</p></header>
      <div className="settings-workspace">
        <nav className="settings-kinds" aria-label="Tipos de cadastro">
          {tabs.map(([value,label]) => <Button key={value} aria-pressed={kind===value} variant={kind===value?"secondary":"ghost"} onClick={()=>{setKind(value);setQuery("");setParentId("");setParentDisciplineId("");setSelectedIds([]);setBulkFailures([]);}}>{label}</Button>)}
        </nav>
        <div className="settings-catalog">
          <h3>{tabLabel}</h3>
          {isBaseTextTab ? <SettingsSearch query={query} onQueryChange={setQuery} label={tabLabel} placeholder="Buscar por título, conteúdo ou ID" /> : <>
          <form onSubmit={create} className="settings-create" aria-describedby="settings-create-description">
            <p id="settings-create-description">Crie um cadastro pelo nome. Assuntos exigem uma disciplina; subassuntos exigem uma disciplina e um assunto ativo dela.</p>
            <div><Label htmlFor="entity-name">Nome</Label><Input id="entity-name" value={name} onChange={(e)=>setName(e.target.value)} placeholder="Nova entidade" /></div>
            {kind==="subtopic"?<div><Label htmlFor="settings-parent-discipline">Disciplina</Label><Select value={parentDisciplineId} onValueChange={(value)=>{setParentDisciplineId(value);setParentId("");}}><SelectTrigger id="settings-parent-discipline" aria-label="Disciplina do subassunto"><SelectValue placeholder="Selecione a disciplina"/></SelectTrigger><SelectContent data-settings-select="">{data.entities.filter((entry)=>entry.kind==="discipline"&&entry.active).map((entry)=><SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}</SelectContent></Select></div>:null}
            {(kind==="topic"||kind==="subtopic") ? <div><Label htmlFor="settings-parent">{kind==="topic"?"Disciplina":"Assunto"}</Label><Select value={parentId} onValueChange={setParentId} disabled={kind==="subtopic"&&!parentDisciplineId}><SelectTrigger id="settings-parent" aria-label={kind==="topic"?"Disciplina do assunto":"Assunto do subassunto"}><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent data-settings-select="">{parents.map((entry)=><SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}</SelectContent></Select></div> : <div className="settings-parent-placeholder" />}
            <Button type="submit" disabled={busy || !name.trim() || ((kind==="topic"||kind==="subtopic")&&!parentId)}><Plus aria-hidden="true" /> Criar</Button>
          </form>
          {selected.length?<SettingsSearch query={query} onQueryChange={setQuery} label={tabLabel} placeholder={kind==="topic"?"Buscar por assunto ou disciplina":kind==="subtopic"?"Buscar por subassunto, assunto ou disciplina":"Buscar pelo nome"} summary={searching?`${visible.length} de ${selected.length} cadastro(s)`:undefined} />:null}
          {visible.length?<div className="settings-selection"><label className="settings-checkbox-target" htmlFor="settings-select-all"><Checkbox id="settings-select-all" aria-label="Selecionar todos os cadastros visíveis" checked={visible.every((item)=>selectedIds.includes(item.id))?true:visible.some((item)=>selectedIds.includes(item.id))?"indeterminate":false} onCheckedChange={(checked)=>setSelectedIds((ids)=>checked===true?[...new Set([...ids,...visible.map((item)=>item.id)])]:ids.filter((id)=>!visible.some((item)=>item.id===id)))}/>Selecionar todos os visíveis</label>{selectedIds.length?<><strong>{selectedIds.length} selecionado(s)</strong><Button size="sm" variant="outline" disabled={busy} onClick={()=>setBulkOpen(true)}><Trash2 aria-hidden="true"/> Excluir selecionados</Button><Button size="sm" variant="ghost" onClick={()=>setSelectedIds([])}>Desselecionar</Button></>:null}</div>:null}
          {bulkFailures.length?<Alert variant="destructive" className="settings-error" role="alert"><AlertTitle>{bulkFailures.length} cadastro(s) preservado(s)</AlertTitle><AlertDescription><ul>{bulkFailures.map((item)=><li key={item.id}>{selected.find((entry)=>entry.id===item.id)?.name||`#${item.id}`}: {item.reason}</li>)}</ul></AlertDescription></Alert>:null}
          {!selected.length?<p className="settings-empty">Nenhum cadastro nesta categoria.</p>:!visible.length?<SettingsSearchEmpty query={query} onClear={()=>setQuery("")} />:null}
          <div className="settings-entities">{visible.map((entity)=><article key={entity.id} className="settings-entity" data-entity-id={entity.id} data-entity-kind={entity.kind} aria-labelledby={`settings-entity-${kind}-${entity.id}`}>
            <div className="settings-entity-heading"><label className="settings-checkbox-target" htmlFor={`settings-check-${kind}-${entity.id}`}><Checkbox id={`settings-check-${kind}-${entity.id}`} aria-label={`Selecionar ${entity.name}`} checked={selectedIds.includes(entity.id)} onCheckedChange={(checked)=>setSelectedIds((ids)=>checked===true?[...new Set([...ids,entity.id])]:ids.filter((id)=>id!==entity.id))}/><span className="sr-only">{entity.name}</span></label><div className="settings-entity-identity"><h4 id={`settings-entity-${kind}-${entity.id}`}>{entity.name}</h4><span className="settings-entity-state">{entity.active?"Ativa":"Inativa"}</span>{entity.parentName?<p>{entity.parentName}</p>:null}</div></div>
            <div className="settings-entity-actions">
              <Button size="sm" variant="outline" aria-label={`Editar ${entity.name}`} onClick={()=>openEdit(entity)} disabled={busy}><Pencil aria-hidden="true" /> Editar</Button>
              <Button size="sm" variant="outline" aria-label={`${entity.active?"Desativar":"Ativar"} ${entity.name}`} onClick={()=>request("PATCH",{kind:entity.kind,id:entity.id,action:"toggle",active:!entity.active})} disabled={busy}><CirclePower aria-hidden="true" /> {entity.active?"Desativar":"Ativar"}</Button>
              <Button size="sm" variant="ghost" aria-label={`Excluir ${entity.name}`} className="settings-danger" onClick={()=>void inspectDelete(entity)} disabled={busy}><Trash2 aria-hidden="true" /> Excluir</Button>
            </div>
            {selected.length>1 ? <details className="settings-merge"><summary>Mesclar com outro cadastro</summary><div><GitMerge className="size-4 text-muted-foreground" aria-hidden="true"/><Select value={mergeTargets[entity.id]||""} onValueChange={(value)=>setMergeTargets((current)=>({...current,[entity.id]:value}))}><SelectTrigger aria-label={`Destino da mesclagem de ${entity.name}`}><SelectValue placeholder="Mesclar em..."/></SelectTrigger><SelectContent data-settings-select="">{selected.filter((entry)=>entry.id!==entity.id).map((entry)=><SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}</SelectContent></Select><Button size="sm" variant="secondary" onClick={()=>merge(entity)} disabled={busy||!mergeTargets[entity.id]}><Check aria-hidden="true" /> Confirmar mesclagem</Button></div></details>:null}
          </article>)}</div>
          </>}
          {/* Sempre montado (oculto fora da aba) para preservar rascunhos ao alternar entre as abas. */}
          <div className="settings-base" hidden={!isBaseTextTab}><BaseTextSettings query={isBaseTextTab?query:""} onClearQuery={()=>setQuery("")} /></div>
        </div>
      </div>
    </section>

    <section className="settings-temporary" aria-labelledby="settings-temporary-title">
      <header className="settings-heading"><h2 id="settings-temporary-title">Dados temporários</h2><p>Confira as importações pendentes antes de remover seus arquivos e candidatos temporários.</p></header>
      <div>{data.temporaryImports.length ? data.temporaryImports.map((item)=><article key={item.id} className="settings-import"><div><h3>{item.originalName}</h3><p>{item.status} · {item.candidateCount} candidato(s) · última atividade {item.lastActivityAt || item.updatedAt}</p></div><Button variant="outline" onClick={()=>cleanupImport(item.id)} disabled={busy}><Trash2 aria-hidden="true" /> Limpar importação pendente</Button></article>) : <p className="settings-empty">Nenhuma importação temporária pendente.</p>}</div>
    </section>
    <section className="settings-maintenance" aria-labelledby="settings-maintenance-title"><header className="settings-heading"><h2 id="settings-maintenance-title">Manutenção</h2><p>Há {data.technicalLogCount} registro(s) técnico(s). Esta ação não apaga questões, respostas, tentativas, simulados, comentários, classificações, estatísticas ou marcações de revisão.</p></header><Button variant="outline" onClick={()=>{if(window.confirm("Esta ação removerá apenas registros técnicos e temporários. Seu histórico de estudo não será apagado.")) void fetch("/api/maintenance",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"clear-logs"})}).then(async(r)=>{const p=await r.json();if(!r.ok)throw new Error(p.error);await load();toast.success(p.message);}).catch((e)=>setError(e.message));}}><Trash2 aria-hidden="true" /> Limpar registros técnicos</Button></section>

    {editEntity&&data?<EntityEditDialog key={editEntity.id} entity={editEntity} entities={data.entities} busy={busy} error={error} onCancel={()=>{setEditEntity(null);setError("");}} onSave={(payload)=>void saveEdit(payload)} />:null}
    <AlertDialog open={bulkOpen} onOpenChange={(open)=>{if(!open&&!busy)setBulkOpen(false);}}><AlertDialogContent data-settings-dialog=""><AlertDialogHeader><AlertDialogTitle>Excluir {selectedIds.length} cadastro(s) selecionado(s)?</AlertDialogTitle><AlertDialogDescription>{kind==="discipline"?"Disciplinas sem vínculos serão excluídas permanentemente.":"Os cadastros selecionados serão excluídos permanentemente."}</AlertDialogDescription></AlertDialogHeader>
    {bulkInUse.length?<p className={kind==="discipline"?"settings-delete-note":"settings-delete-warning"} role="note">{kind==="discipline"
      ?`${bulkInUse.length} disciplina(s) em uso por questões, candidatas ou assuntos serão preservadas. Para excluí-las, mescle-as com outra disciplina ou use a exclusão individual.`
      :`${bulkInUse.length} cadastro(s) estão em uso (${bulkInUse.reduce((total,entry)=>total+entry.relatedCount,0)} vínculo(s)). Os vínculos com questões e candidatas serão desfeitos${kind==="topic"?" e os subassuntos desses assuntos também serão excluídos":""}. Nenhuma questão será apagada.`}</p>:null}
    <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event)=>{event.preventDefault();void deleteSelected();}} className="bg-[var(--error)] text-[var(--error-bg)]">{busy?"Excluindo…":"Excluir selecionados"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!deleteEntity} onOpenChange={(open)=>{if(!open&&!busy){setDeleteEntity(null);setDeleteImpact(null);}}}><AlertDialogContent data-settings-dialog=""><AlertDialogHeader><AlertDialogTitle>{deleteFinalStep?"Confirmar exclusão permanente?":`Excluir “${deleteEntity?.name}”?`}</AlertDialogTitle><AlertDialogDescription>{deleteFinalStep?"Esta ação removerá permanentemente os registros relacionados e não poderá ser desfeita.":!deleteImpact?"Consultando relacionamentos...":"Confira o impacto desta exclusão."}</AlertDialogDescription></AlertDialogHeader>
    {!deleteFinalStep&&deleteImpact?.dependencies.length?<ul className="settings-dependencies">{deleteImpact.dependencies.map((entry)=><li key={entry.label}><strong>{entry.count} {entry.label.toLowerCase()}</strong><span>{entry.consequence}</span></li>)}</ul>:null}
    {deleteImpact&&!deleteImpact.preservesQuestions&&deleteQuestionCount?<p className="settings-delete-warning" role="note">{deleteQuestionCount} questão(ões) usam esta disciplina, que é obrigatória nas questões. Se você continuar, elas serão <strong>excluídas permanentemente</strong>, com tentativas e vínculos de simulado. Para preservá-las, cancele e use “Mesclar com outro cadastro” para movê-las a outra disciplina antes de excluir.</p>:null}
    {!deleteFinalStep&&deleteImpact?.preservesQuestions&&deleteImpact.dependencies.length?<p className="settings-delete-note">Nenhuma questão será apagada: os vínculos acima são desfeitos junto com a exclusão, em uma única operação.</p>:null}
    <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>{!deleteFinalStep&&deleteEntity?.active?<Button variant="outline" disabled={busy} onClick={async()=>{if(await request("PATCH",{kind:deleteEntity.kind,id:deleteEntity.id,action:"toggle",active:false}))setDeleteEntity(null);}}>Desativar</Button>:null}{!deleteFinalStep&&selected.length>1?<Button variant="outline" onClick={()=>{setDeleteEntity(null);toast.info("Escolha o destino em Mesclar com outro cadastro, abaixo da entidade.");}}>Mesclar</Button>:null}<AlertDialogAction disabled={busy||!deleteImpact} onClick={(event)=>{event.preventDefault();if(deleteImpact?.requiresPermanent&&!deleteFinalStep)setDeleteFinalStep(true);else void confirmDelete();}} className="bg-[var(--error)] text-[var(--error-bg)]">{deleteImpact?.requiresPermanent&&!deleteFinalStep?"Continuar":"Excluir permanentemente"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function SettingsPageHeading(){return <PageHeading eyebrow="Seu espaço" title="Configurações" description="Ajuste a aparência, organize seu acervo e gerencie importações pendentes." />;}
