"use client";

import "./settings.css";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Check, CirclePower, GitMerge, Loader2, Moon, Pencil, Plus, Sun, Trash2 } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { PageHeading } from "@/components/page-heading";
import { BaseTextSettings } from "@/components/base-text-settings";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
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

  async function rename(entity: ManagedEntity) {
    const next = window.prompt(`Novo nome para “${entity.name}”:`, entity.name);
    if (!next || next.trim() === entity.name) return;
    await request("PATCH", { kind: entity.kind, id: entity.id, action: "update", name: next, parentId: entity.parentId, sortOrder: entity.sortOrder });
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
    if(success){setDeleteEntity(null);setDeleteImpact(null);}
  }

  async function deleteSelected(){
    if(!selectedIds.length||busy||!window.confirm(`Excluir ${selectedIds.length} cadastro(s) selecionado(s)? Os itens em uso serão preservados.`))return;
    setBusy(true);setError("");setBulkFailures([]);
    try{
      let affected=0;
      const failed:Array<{id:number;reason:string}>=[];
      for(let index=0;index<selectedIds.length;index+=100){
        const response=await fetch("/api/settings/entities/bulk",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind,ids:selectedIds.slice(index,index+100)})});
        const payload=await response.json() as {error?:string;affected?:number;results?:Array<{id:number;ok:boolean;reason?:string}>};
        if(!response.ok){failed.push(...selectedIds.slice(index).map((id)=>({id,reason:payload.error||"Exclusão não concluída."})));break;}
        affected+=payload.affected??0;
        failed.push(...(payload.results??[]).filter((item)=>!item.ok).map((item)=>({id:item.id,reason:item.reason||"Bloqueado."})));
      }
      setBulkFailures(failed);setSelectedIds(failed.map((item)=>item.id));
      if(affected){await load();window.dispatchEvent(new Event("bank-meta-changed"));}
      toast.info(`${affected} cadastro(s) excluído(s); ${failed.length} bloqueado(s).`);
    }catch(reason){setError(reason instanceof Error?reason.message:"Exclusão não concluída.");}
    finally{setBusy(false);}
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
      <header className="settings-heading"><h2 id="settings-organization-title">Organização do banco</h2><p>Gerencie os cadastros usados pelas questões. As ações de criar, renomear, ativar, mesclar e excluir são aplicadas ao acervo após a confirmação do servidor.</p></header>
      <div className="settings-workspace">
        <nav className="settings-kinds" aria-label="Tipos de cadastro">
          {kinds.map(([value,label]) => <Button key={value} aria-pressed={kind===value} variant={kind===value?"secondary":"ghost"} onClick={()=>{setKind(value);setParentId("");setParentDisciplineId("");setSelectedIds([]);setBulkFailures([]);}}>{label}</Button>)}
        </nav>
        <div className="settings-catalog">
          <h3>{kinds.find(([value])=>value===kind)?.[1]}</h3>
          <form onSubmit={create} className="settings-create" aria-describedby="settings-create-description">
            <p id="settings-create-description">Crie um cadastro pelo nome. Assuntos exigem uma disciplina; subassuntos exigem uma disciplina e um assunto ativo dela.</p>
            <div><Label htmlFor="entity-name">Nome</Label><Input id="entity-name" value={name} onChange={(e)=>setName(e.target.value)} placeholder="Nova entidade" /></div>
            {kind==="subtopic"?<div><Label htmlFor="settings-parent-discipline">Disciplina</Label><Select value={parentDisciplineId} onValueChange={(value)=>{setParentDisciplineId(value);setParentId("");}}><SelectTrigger id="settings-parent-discipline" aria-label="Disciplina do subassunto"><SelectValue placeholder="Selecione a disciplina"/></SelectTrigger><SelectContent data-settings-select="">{data.entities.filter((entry)=>entry.kind==="discipline"&&entry.active).map((entry)=><SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}</SelectContent></Select></div>:null}
            {(kind==="topic"||kind==="subtopic") ? <div><Label htmlFor="settings-parent">{kind==="topic"?"Disciplina":"Assunto"}</Label><Select value={parentId} onValueChange={setParentId} disabled={kind==="subtopic"&&!parentDisciplineId}><SelectTrigger id="settings-parent" aria-label={kind==="topic"?"Disciplina do assunto":"Assunto do subassunto"}><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent data-settings-select="">{parents.map((entry)=><SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}</SelectContent></Select></div> : <div className="settings-parent-placeholder" />}
            <Button type="submit" disabled={busy || !name.trim() || ((kind==="topic"||kind==="subtopic")&&!parentId)}><Plus aria-hidden="true" /> Criar</Button>
          </form>
          {selected.length?<div className="settings-selection"><label className="settings-checkbox-target" htmlFor="settings-select-all"><Checkbox id="settings-select-all" aria-label="Selecionar todos os cadastros visíveis" checked={selected.every((item)=>selectedIds.includes(item.id))?true:selected.some((item)=>selectedIds.includes(item.id))?"indeterminate":false} onCheckedChange={(checked)=>setSelectedIds((ids)=>checked===true?[...new Set([...ids,...selected.map((item)=>item.id)])]:ids.filter((id)=>!selected.some((item)=>item.id===id)))}/>Selecionar todos os visíveis</label>{selectedIds.length?<><strong>{selectedIds.length} selecionado(s)</strong><Button size="sm" variant="outline" disabled={busy} onClick={()=>void deleteSelected()}><Trash2 aria-hidden="true"/> Excluir selecionados</Button><Button size="sm" variant="ghost" onClick={()=>setSelectedIds([])}>Desselecionar</Button></>:null}</div>:null}
          {bulkFailures.length?<Alert variant="destructive" className="settings-error" role="alert"><AlertTitle>{bulkFailures.length} cadastro(s) preservado(s)</AlertTitle><AlertDescription><ul>{bulkFailures.map((item)=><li key={item.id}>{selected.find((entry)=>entry.id===item.id)?.name||`#${item.id}`}: {item.reason}</li>)}</ul></AlertDescription></Alert>:null}
          {!selected.length?<p className="settings-empty">Nenhum cadastro nesta categoria.</p>:null}
          <div className="settings-entities">{selected.map((entity)=><article key={entity.id} className="settings-entity" data-entity-id={entity.id} data-entity-kind={entity.kind} aria-labelledby={`settings-entity-${kind}-${entity.id}`}>
            <div className="settings-entity-heading"><label className="settings-checkbox-target" htmlFor={`settings-check-${kind}-${entity.id}`}><Checkbox id={`settings-check-${kind}-${entity.id}`} aria-label={`Selecionar ${entity.name}`} checked={selectedIds.includes(entity.id)} onCheckedChange={(checked)=>setSelectedIds((ids)=>checked===true?[...new Set([...ids,entity.id])]:ids.filter((id)=>id!==entity.id))}/><span className="sr-only">{entity.name}</span></label><div className="settings-entity-identity"><h4 id={`settings-entity-${kind}-${entity.id}`}>{entity.name}</h4><span className="settings-entity-state">{entity.active?"Ativa":"Inativa"}</span>{entity.parentName?<p>{entity.parentName}</p>:null}</div></div>
            <div className="settings-entity-actions">
              <Button size="sm" variant="outline" aria-label={`Renomear ${entity.name}`} onClick={()=>rename(entity)} disabled={busy}><Pencil aria-hidden="true" /> Renomear</Button>
              <Button size="sm" variant="outline" aria-label={`${entity.active?"Desativar":"Ativar"} ${entity.name}`} onClick={()=>request("PATCH",{kind:entity.kind,id:entity.id,action:"toggle",active:!entity.active})} disabled={busy}><CirclePower aria-hidden="true" /> {entity.active?"Desativar":"Ativar"}</Button>
              <Button size="sm" variant="ghost" aria-label={`Excluir ${entity.name}`} className="settings-danger" onClick={()=>void inspectDelete(entity)} disabled={busy}><Trash2 aria-hidden="true" /> Excluir</Button>
            </div>
            {selected.length>1 ? <details className="settings-merge"><summary>Mesclar com outro cadastro</summary><div><GitMerge className="size-4 text-muted-foreground" aria-hidden="true"/><Select value={mergeTargets[entity.id]||""} onValueChange={(value)=>setMergeTargets((current)=>({...current,[entity.id]:value}))}><SelectTrigger aria-label={`Destino da mesclagem de ${entity.name}`}><SelectValue placeholder="Mesclar em..."/></SelectTrigger><SelectContent data-settings-select="">{selected.filter((entry)=>entry.id!==entity.id).map((entry)=><SelectItem key={entry.id} value={String(entry.id)}>{entry.name}</SelectItem>)}</SelectContent></Select><Button size="sm" variant="secondary" onClick={()=>merge(entity)} disabled={busy||!mergeTargets[entity.id]}><Check aria-hidden="true" /> Confirmar mesclagem</Button></div></details>:null}
          </article>)}</div>
        </div>
      </div>
    </section>

    <section className="settings-base" aria-labelledby="settings-base-title"><h2 id="settings-base-title">Textos-base</h2><BaseTextSettings /></section>
    <section className="settings-temporary" aria-labelledby="settings-temporary-title">
      <header className="settings-heading"><h2 id="settings-temporary-title">Dados temporários</h2><p>Confira as importações pendentes antes de remover seus arquivos e candidatos temporários.</p></header>
      <div>{data.temporaryImports.length ? data.temporaryImports.map((item)=><article key={item.id} className="settings-import"><div><h3>{item.originalName}</h3><p>{item.status} · {item.candidateCount} candidato(s) · última atividade {item.lastActivityAt || item.updatedAt}</p></div><Button variant="outline" onClick={()=>cleanupImport(item.id)} disabled={busy}><Trash2 aria-hidden="true" /> Limpar importação pendente</Button></article>) : <p className="settings-empty">Nenhuma importação temporária pendente.</p>}</div>
    </section>
    <section className="settings-maintenance" aria-labelledby="settings-maintenance-title"><header className="settings-heading"><h2 id="settings-maintenance-title">Manutenção</h2><p>Há {data.technicalLogCount} registro(s) técnico(s). Esta ação não apaga questões, respostas, tentativas, simulados, comentários, classificações, estatísticas ou marcações de revisão.</p></header><Button variant="outline" onClick={()=>{if(window.confirm("Esta ação removerá apenas registros técnicos e temporários. Seu histórico de estudo não será apagado.")) void fetch("/api/maintenance",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"clear-logs"})}).then(async(r)=>{const p=await r.json();if(!r.ok)throw new Error(p.error);await load();toast.success(p.message);}).catch((e)=>setError(e.message));}}><Trash2 aria-hidden="true" /> Limpar registros técnicos</Button></section>

    <AlertDialog open={!!deleteEntity} onOpenChange={(open)=>{if(!open&&!busy){setDeleteEntity(null);setDeleteImpact(null);}}}><AlertDialogContent data-settings-dialog=""><AlertDialogHeader><AlertDialogTitle>{deleteFinalStep?"Confirmar exclusão permanente?":`Excluir “${deleteEntity?.name}”?`}</AlertDialogTitle><AlertDialogDescription>{deleteFinalStep?"Esta ação removerá permanentemente os registros relacionados e não poderá ser desfeita.":!deleteImpact?"Consultando relacionamentos...":"Confira o impacto desta exclusão."}</AlertDialogDescription></AlertDialogHeader>
    {!deleteFinalStep&&deleteImpact?.dependencies.length?<ul className="settings-dependencies">{deleteImpact.dependencies.map((entry)=><li key={entry.label}><strong>{entry.count} {entry.label.toLowerCase()}</strong><span>{entry.consequence}</span></li>)}</ul>:null}
    <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>{!deleteFinalStep&&deleteEntity?.active?<Button variant="outline" disabled={busy} onClick={async()=>{if(await request("PATCH",{kind:deleteEntity.kind,id:deleteEntity.id,action:"toggle",active:false}))setDeleteEntity(null);}}>Desativar</Button>:null}{!deleteFinalStep&&selected.length>1?<Button variant="outline" onClick={()=>{setDeleteEntity(null);toast.info("Escolha o destino em Mesclar com outro cadastro, abaixo da entidade.");}}>Mesclar</Button>:null}<AlertDialogAction disabled={busy||!deleteImpact} onClick={(event)=>{event.preventDefault();if(deleteImpact?.requiresPermanent&&!deleteFinalStep)setDeleteFinalStep(true);else void confirmDelete();}} className="bg-[var(--error)] text-[var(--error-bg)]">{deleteImpact?.requiresPermanent&&!deleteFinalStep?"Continuar":"Excluir permanentemente"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function SettingsPageHeading(){return <PageHeading eyebrow="Seu espaço" title="Configurações" description="Ajuste a aparência, organize seu acervo e gerencie importações pendentes." />;}
