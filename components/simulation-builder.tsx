"use client";
/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-location-assign-relative-destination -- preserve the v24 direct navigation */

import "./simulations.css";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, History, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/page-heading";
import { CatalogMultiFilter } from "@/components/catalog-multi-filter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Discipline, ManagedEntity, MetaCatalog, SimulationSummary, Topic } from "@/lib/types";

type Allocation = { key: number; disciplineId: string; topicId: string; subtopicId: string; quantity: string };
type Insufficient = { disciplineId: number; disciplineName: string; topicId?:number|null; subtopicId?:number|null; quantity: number; available: number };

const defaultFilters = {
  sourceMode: "official-external",
  boardIds: [] as number[],
  organizationIds: [] as number[],
  contestIds: [] as number[],
  roleIds: [] as number[],
  difficultyIds: [] as number[],
  years: [] as number[],
  neverAnswered: false,
  previouslyWrong: false,
  markedReview: false,
  withComment: false,
  classifiedOnly: false,
  excludeAnnulled: true,
};

export function SimulationBuilder() {
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [topics,setTopics]=useState<Topic[]>([]);
  const [subtopics,setSubtopics]=useState<ManagedEntity[]>([]);
  const [catalog,setCatalog]=useState<MetaCatalog|null>(null);
  const [simulations, setSimulations] = useState<SimulationSummary[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([{ key: 1, disciplineId: "", topicId:"", subtopicId:"", quantity: "10" }]);
  const [creationMode,setCreationMode]=useState<"automatic"|"custom">("automatic");
  const [allDisciplines,setAllDisciplines]=useState(true);
  const [automaticIds,setAutomaticIds]=useState<number[]>([]);
  const [automaticQuantity,setAutomaticQuantity]=useState("10");
  const [filters, setFilters] = useState(defaultFilters);
  const [title, setTitle] = useState("");
  const [timerMode, setTimerMode] = useState("Sem cronômetro");
  const [hours, setHours] = useState("1");
  const [minutes, setMinutes] = useState("0");
  const [insufficient, setInsufficient] = useState<Insufficient[]>([]);
  const [totalAvailable,setTotalAvailable]=useState<number|null>(null);
  const [working, setWorking] = useState(false);
  const workingRef = useRef(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getMeta(),
      fetch("/api/simulations?limit=5", { cache: "no-store" }).then((response) => response.json() as Promise<{ simulations: SimulationSummary[] }>),
    ]).then(([meta, history]) => {
      setDisciplines(meta.disciplines || []);
      setTopics(meta.topics||[]);setSubtopics(meta.subtopics||[]);
      setCatalog(meta);
      setSimulations(history.simulations || []);
    }).catch(() => toast.error("Não foi possível carregar a configuração de simulados.")).finally(() => setLoading(false));
  }, []);

  function changeAllocation(key: number, field: "disciplineId" | "topicId" | "subtopicId" | "quantity", value: string) {
    setInsufficient([]);
    setTotalAvailable(null);
    setAllocations((current) => current.map((item) => item.key === key ? { ...item, [field]: value,
      ...(field==="disciplineId"?{topicId:"",subtopicId:""}:field==="topicId"?{subtopicId:""}:{}) } : item));
  }

  function addAllocation() {
    setInsufficient([]);
    setAllocations((current) => [...current, { key: Date.now(), disciplineId: "", topicId:"", subtopicId:"", quantity: "5" }]);
  }

  async function createSimulation(allowPartial = false, includeAnswered = false) {
    if (workingRef.current) return;
    workingRef.current = true;
    setWorking(true);
    setInsufficient([]);
    const effectiveFilters = includeAnswered ? { ...filters, neverAnswered: false } : filters;
    if (includeAnswered) setFilters(effectiveFilters);
    try {
      const response = await fetch("/api/simulations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          mode:creationMode,
          disciplineIds:creationMode==="automatic"?(allDisciplines?[]:automaticIds):undefined,
          quantity:creationMode==="automatic"?Number(automaticQuantity):undefined,
          allocations: creationMode==="custom"?allocations.map((item) => ({ disciplineId: Number(item.disciplineId), topicId:Number(item.topicId)||null, subtopicId:Number(item.subtopicId)||null, quantity: Number(item.quantity) })):undefined,
          filters: effectiveFilters,
          timerMode,
          timeLimitSeconds: timerMode === "Tempo limite" ? Number(hours) * 3600 + Number(minutes) * 60 : null,
          allowPartial,
        }),
      });
      const payload = (await response.json()) as { simulationId?: number; error?: string; insufficient?: Insufficient[];available?:number };
      if (response.status === 409 && payload.insufficient) {
        setInsufficient(payload.insufficient);
        setTotalAvailable(Number.isSafeInteger(payload.available)?payload.available:null);
        toast.warning(payload.error||"Quantidade insuficiente para a configuração escolhida.");
        return;
      }
      if (!response.ok || !payload.simulationId) throw new Error(payload.error);
      window.location.assign(`/simulados/${payload.simulationId}`);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível criar o simulado.");
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }

  if (loading) return <p role="status" className="sim-loading">Carregando configuração de simulados…</p>;

  return (
    <div data-simulation-builder="">
      <PageHeading title="Simulados" description="Configure a prova e o tempo. A correção será liberada após a finalização." actions={<Button variant="outline" asChild><a href="/simulados/historico"><History /> Histórico</a></Button>} />

      <div className="sim-builder-grid">
        <section className="sim-composition" aria-labelledby="sim-composition-title"><header className="sim-section-heading"><h2 id="sim-composition-title">Composição da prova</h2></header><div className="space-y-5">
          <div><Label className="mb-2">Nome do simulado (opcional)</Label><Input aria-label="Nome do simulado" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Revisão semanal" /></div>
          <fieldset className="flex flex-wrap gap-4"><legend className="mb-2 text-sm font-medium">Distribuição</legend><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-mode" checked={creationMode==="automatic"} onChange={()=>setCreationMode("automatic")}/>Automática</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-mode" checked={creationMode==="custom"} onChange={()=>setCreationMode("custom")}/>Personalizada por blocos</label></fieldset>
          {creationMode==="automatic"?<div className="space-y-3"><fieldset className="space-y-2"><legend className="text-sm font-medium">Disciplinas</legend><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-disciplines" checked={allDisciplines} onChange={()=>setAllDisciplines(true)}/>Todas as disciplinas ativas</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-disciplines" checked={!allDisciplines} onChange={()=>setAllDisciplines(false)}/>Escolher disciplinas</label>{!allDisciplines?<div className="sim-discipline-list">{disciplines.map((entry)=><label key={entry.id} className="flex items-center gap-2 text-sm"><Checkbox checked={automaticIds.includes(entry.id)} onCheckedChange={(checked)=>setAutomaticIds((current)=>checked===true?[...current,entry.id]:current.filter((id)=>id!==entry.id))}/>{entry.name}</label>)}<div className="flex flex-wrap gap-2 sm:col-span-2"><Button variant="outline" size="sm" onClick={()=>setAutomaticIds(disciplines.map((entry)=>entry.id))}>Selecionar todas</Button><Button variant="ghost" size="sm" onClick={()=>setAutomaticIds([])}>Limpar seleção</Button></div></div>:null}</fieldset><div><Label className="mb-2">Quantidade total</Label><Input type="number" aria-label="Quantidade total de questões" min={1} max={100} value={automaticQuantity} onChange={(event)=>setAutomaticQuantity(event.target.value)}/><p className="mt-1 text-xs text-muted-foreground">Distribuição aproximada; vagas disponíveis nas outras disciplinas selecionadas completam a quantidade.</p></div></div>:<>
          <div className="space-y-3">{allocations.map((item) => <div key={item.key} className="sim-allocation">
            <Select value={item.disciplineId} onValueChange={(value) => changeAllocation(item.key, "disciplineId", value)}><SelectTrigger className="w-full" aria-label="Disciplina do simulado"><SelectValue placeholder="Disciplina" /></SelectTrigger><SelectContent>{disciplines.map((discipline) => <SelectItem key={discipline.id} value={String(discipline.id)}>{discipline.name}</SelectItem>)}</SelectContent></Select>
            <Select value={item.topicId||"all"} onValueChange={(value)=>changeAllocation(item.key,"topicId",value==="all"?"":value)} disabled={!item.disciplineId}><SelectTrigger className="w-full" aria-label="Assunto do simulado"><SelectValue placeholder="Todos os assuntos"/></SelectTrigger><SelectContent><SelectItem value="all">Todos os assuntos</SelectItem>{topics.filter((topic)=>String(topic.disciplineId)===item.disciplineId).map((topic)=><SelectItem key={topic.id} value={String(topic.id)}>{topic.name}</SelectItem>)}</SelectContent></Select>
            <Select value={item.subtopicId||"all"} onValueChange={(value)=>changeAllocation(item.key,"subtopicId",value==="all"?"":value)} disabled={!item.topicId}><SelectTrigger className="w-full" aria-label="Subassunto do simulado"><SelectValue placeholder="Todos os subassuntos"/></SelectTrigger><SelectContent><SelectItem value="all">Todos os subassuntos</SelectItem>{subtopics.filter((subtopic)=>String(subtopic.parentId)===item.topicId).map((subtopic)=><SelectItem key={subtopic.id} value={String(subtopic.id)}>{subtopic.name}</SelectItem>)}</SelectContent></Select>
            <Input type="number" min={1} max={100} value={item.quantity} onChange={(event) => changeAllocation(item.key, "quantity", event.target.value)} aria-label="Quantidade" />
            <Button type="button" variant="ghost" size="icon" aria-label="Remover disciplina do simulado" disabled={allocations.length === 1} onClick={() => setAllocations((current) => current.filter((row) => row.key !== item.key))}><Trash2 /></Button>
          </div>)}</div>
          <Button variant="outline" onClick={addAllocation}><Plus /> Adicionar disciplina</Button>
          <p className="text-sm text-muted-foreground">Total solicitado: <strong>{allocations.reduce((n,item)=>n+(Number(item.quantity)||0),0)}</strong> questões. Cada bloco mantém seus filtros de assunto e subassunto.</p>
          </>}

          <div className="sim-time-settings"><div><Label className="mb-2">Cronômetro</Label><Select value={timerMode} onValueChange={setTimerMode}><SelectTrigger className="w-full" aria-label="Cronômetro"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Sem cronômetro">Sem cronômetro</SelectItem><SelectItem value="Crescente">Cronômetro crescente</SelectItem><SelectItem value="Tempo limite">Tempo limite</SelectItem></SelectContent></Select></div>{timerMode === "Tempo limite" ? <><div><Label className="mb-2">Horas</Label><Input aria-label="Horas" type="number" min={0} max={23} value={hours} onChange={(event) => setHours(event.target.value)} /></div><div><Label className="mb-2">Minutos</Label><Input aria-label="Minutos" type="number" min={0} max={59} value={minutes} onChange={(event) => setMinutes(event.target.value)} /></div></> : null}</div>
        </div></section>

        <details className="sim-filter-panel" open><summary>Filtros de seleção</summary><div className="space-y-4">
          <div><Label className="mb-2">Origem</Label><Select value={filters.sourceMode} onValueChange={(value) => setFilters((current) => ({ ...current, sourceMode: value }))}><SelectTrigger className="w-full" aria-label="Origem"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="official">Apenas oficiais</SelectItem><SelectItem value="official-external">Oficial + material externo</SelectItem><SelectItem value="all">Todas, incluindo geradas por IA</SelectItem></SelectContent></Select></div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <CatalogMultiFilter label="Bancas" items={catalog?.boards||[]} selected={filters.boardIds} onChange={(ids)=>setFilters((current)=>({...current,boardIds:ids}))}/>
            <CatalogMultiFilter label="Órgãos" items={catalog?.organizations||[]} selected={filters.organizationIds} onChange={(ids)=>setFilters((current)=>({...current,organizationIds:ids}))}/>
            <CatalogMultiFilter label="Concursos" items={catalog?.contests||[]} selected={filters.contestIds} onChange={(ids)=>setFilters((current)=>({...current,contestIds:ids}))}/>
            <CatalogMultiFilter label="Cargos" items={catalog?.roles||[]} selected={filters.roleIds} onChange={(ids)=>setFilters((current)=>({...current,roleIds:ids}))}/>
            <CatalogMultiFilter label="Dificuldades" items={catalog?.difficulties||[]} selected={filters.difficultyIds} onChange={(ids)=>setFilters((current)=>({...current,difficultyIds:ids}))}/>
            <CatalogMultiFilter label="Anos" items={(catalog?.years||[]).map((year)=>({id:year,name:String(year)}))} selected={filters.years} onChange={(ids)=>setFilters((current)=>({...current,years:ids}))}/>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">{[
            ["neverAnswered", "Nunca respondidas"], ["previouslyWrong", "Já erradas"], ["markedReview", "Marcadas para revisão"], ["withComment", "Com comentário"], ["classifiedOnly", "Somente classificadas"], ["excludeAnnulled", "Excluir anuladas"],
          ].map(([key, label]) => <label key={key} className="flex items-center gap-3 py-2 text-sm"><Checkbox checked={Boolean(filters[key as keyof typeof filters])} onCheckedChange={(checked) => setFilters((current) => ({ ...current, [key]: checked === true }))} /><span>{label}</span></label>)}</div>

        </div></details>
      </div>
      <div className="sim-create-bar"><p>A disponibilidade será verificada ao criar o simulado.</p>          <Button size="lg" className="sim-create-button" disabled={working || (creationMode==="automatic"&&(!allDisciplines&&!automaticIds.length || !Number.isSafeInteger(Number(automaticQuantity)) || Number(automaticQuantity)<1 || Number(automaticQuantity)>100))} onClick={() => createSimulation(false)}>{working ? "Verificando disponibilidade..." : "Criar simulado"} <ArrowRight /></Button></div>

      {insufficient.length ? <section className="sim-insufficient" role="status"><header className="sim-section-heading"><h2>Quantidade insuficiente</h2></header><div><div className="space-y-2">{insufficient.map((item,index) => <div key={`${item.disciplineId}-${item.topicId||0}-${index}`} className="flex flex-wrap justify-between gap-2 rounded-xl bg-muted p-3 text-sm"><span>{item.disciplineName}{item.topicId?` · ${topics.find((topic)=>topic.id===item.topicId)?.name||"Assunto"}`:""}{item.subtopicId?` · ${subtopics.find((sub)=>sub.id===item.subtopicId)?.name||"Subassunto"}`:""}</span><span>Solicitado: <strong>{item.quantity}</strong> · Disponível: <strong>{item.available}</strong></span></div>)}</div><div className="mt-5 flex flex-wrap gap-2">{creationMode==="automatic"&&totalAvailable&&totalAvailable>0?<Button disabled={working} onClick={()=>{setAutomaticQuantity(String(totalAvailable));setInsufficient([]);}}>Reduzir para {totalAvailable}</Button>:null}{creationMode==="custom"?<Button disabled={working} onClick={()=>{setAllocations((current)=>{const next=current.map((item)=>{const match=insufficient.find((entry)=>entry.disciplineId===Number(item.disciplineId)&&(entry.topicId||null)===(Number(item.topicId)||null)&&(entry.subtopicId||null)===(Number(item.subtopicId)||null));return match?{...item,quantity:String(match.available)}:item;}).filter((item)=>Number(item.quantity)>0);if(!next.length){toast.warning("Nenhum bloco possui questões disponíveis. Altere os filtros.");return current;}return next;});setInsufficient([]);}}>Reduzir blocos para disponíveis</Button>:null}<Button variant="outline" disabled={working} onClick={() => setInsufficient([])}>Alterar filtros</Button>{filters.neverAnswered ? <Button variant="secondary" disabled={working} onClick={() => createSimulation(false, true)}>Incluir já respondidas</Button> : null}</div></div></section> : null}

      <section className="sim-recents"><header className="sim-section-heading"><h2>Simulados recentes</h2><Button variant="ghost" size="sm" asChild><a href="/simulados/historico">Ver todos <ArrowRight /></a></Button></header><div className="sim-recent-list">{simulations.length ? simulations.map((simulation) => <a key={simulation.id} href={`/simulados/${simulation.id}`} className="sim-recent-link control-focus"><div className="min-w-0 flex-1"><p className="font-medium">{simulation.title || `Simulado #${simulation.id}`}</p><p className="text-xs text-muted-foreground">{simulation.totalQuestions} questões · {simulation.answeredCount ?? "—"} respondidas</p></div><span className="sim-status">{simulation.status}</span>{simulation.status === "Finalizado" ? <strong>{simulation.grossPercent}%</strong> : null}</a>) : <p className="py-8 text-center text-sm text-muted-foreground">Nenhum simulado criado.</p>}</div></section>
    </div>
  );
}
