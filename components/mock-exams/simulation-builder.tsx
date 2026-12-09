"use client";
/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-location-assign-relative-destination -- plain links and a full page load open mock exams with fresh server data */

import "./simulations.css";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, History, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/shell/page-heading";
import { CatalogMultiFilter } from "@/components/shared/catalog-multi-filter";
import { enumLabel } from "@/lib/i18n/labels";
import { ATTEMPT_HISTORIES, type AttemptHistory } from "@/lib/attempt-history";
import { useI18n } from "@/components/providers/i18n-provider";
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
  answeredOnly: false,
  previouslyWrong: false,
  markedReview: false,
  withComment: false,
  classifiedOnly: false,
  excludeAnnulled: true,
};

/** The two payload flags behind the single attempt history selector. */
function historyOf(filters: { neverAnswered: boolean; answeredOnly: boolean }): AttemptHistory {
  return filters.neverAnswered ? "unanswered" : filters.answeredOnly ? "answered" : "all";
}

export function SimulationBuilder() {
  const { t, formatPercent } = useI18n();
  const B = t.simBuilder;
  const C = t.catalog;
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
    }).catch(() => toast.error(B.loadFailed)).finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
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
        setTotalAvailable(Number.isSafeInteger(payload.available)?payload.available as number:null);
        toast.warning(payload.error||B.insufficientToast);
        return;
      }
      if (!response.ok || !payload.simulationId) throw new Error(payload.error);
      window.location.assign(`/mock-exams/${payload.simulationId}`);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : B.createFailed);
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }

  if (loading) return <p role="status" className="sim-loading">{B.loading}</p>;

  return (
    <div data-simulation-builder="">
      <PageHeading title={B.title} description={B.description} actions={<Button variant="outline" asChild><a href="/mock-exams/history"><History /> {B.history}</a></Button>} />

      <div className="sim-builder-grid">
        <section className="sim-composition" aria-labelledby="sim-composition-title"><header className="sim-section-heading"><h2 id="sim-composition-title">{B.composition}</h2></header><div className="space-y-5">
          <div><Label className="mb-2">{B.name}</Label><Input aria-label={B.nameLabel} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={B.namePlaceholder} /></div>
          <fieldset className="flex flex-wrap gap-4"><legend className="mb-2 text-sm font-medium">{B.distribution}</legend><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-mode" checked={creationMode==="automatic"} onChange={()=>setCreationMode("automatic")}/>{B.automatic}</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-mode" checked={creationMode==="custom"} onChange={()=>setCreationMode("custom")}/>{B.custom}</label></fieldset>
          {creationMode==="automatic"?<div className="space-y-3"><fieldset className="space-y-2"><legend className="text-sm font-medium">{B.subjects}</legend><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-disciplines" checked={allDisciplines} onChange={()=>setAllDisciplines(true)}/>{B.allSubjects}</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="simulation-disciplines" checked={!allDisciplines} onChange={()=>setAllDisciplines(false)}/>{B.chooseSubjects}</label>{!allDisciplines?<div className="sim-discipline-list">{disciplines.map((entry)=><label key={entry.id} className="flex items-center gap-2 text-sm"><Checkbox checked={automaticIds.includes(entry.id)} onCheckedChange={(checked)=>setAutomaticIds((current)=>checked===true?[...current,entry.id]:current.filter((id)=>id!==entry.id))}/>{entry.name}</label>)}<div className="flex flex-wrap gap-2 sm:col-span-2"><Button variant="outline" size="sm" onClick={()=>setAutomaticIds(disciplines.map((entry)=>entry.id))}>{B.selectAll}</Button><Button variant="ghost" size="sm" onClick={()=>setAutomaticIds([])}>{B.clearSelection}</Button></div></div>:null}</fieldset><div><Label className="mb-2">{B.totalQuantity}</Label><Input type="number" aria-label={B.totalQuantityLabel} min={1} max={100} value={automaticQuantity} onChange={(event)=>setAutomaticQuantity(event.target.value)}/><p className="mt-1 text-xs text-muted-foreground">{B.totalHint}</p></div></div>:<>
          <div className="space-y-3">{allocations.map((item) => <div key={item.key} className="sim-allocation">
            <Select value={item.disciplineId} onValueChange={(value) => changeAllocation(item.key, "disciplineId", value)}><SelectTrigger className="w-full" aria-label={B.blockSubject}><SelectValue placeholder={B.subject} /></SelectTrigger><SelectContent>{disciplines.map((discipline) => <SelectItem key={discipline.id} value={String(discipline.id)}>{discipline.name}</SelectItem>)}</SelectContent></Select>
            <Select value={item.topicId||"all"} onValueChange={(value)=>changeAllocation(item.key,"topicId",value==="all"?"":value)} disabled={!item.disciplineId}><SelectTrigger className="w-full" aria-label={B.blockTopic}><SelectValue placeholder={B.allTopics}/></SelectTrigger><SelectContent><SelectItem value="all">{B.allTopics}</SelectItem>{topics.filter((topic)=>String(topic.disciplineId)===item.disciplineId).map((topic)=><SelectItem key={topic.id} value={String(topic.id)}>{topic.name}</SelectItem>)}</SelectContent></Select>
            <Select value={item.subtopicId||"all"} onValueChange={(value)=>changeAllocation(item.key,"subtopicId",value==="all"?"":value)} disabled={!item.topicId}><SelectTrigger className="w-full" aria-label={B.blockSubtopic}><SelectValue placeholder={B.allSubtopics}/></SelectTrigger><SelectContent><SelectItem value="all">{B.allSubtopics}</SelectItem>{subtopics.filter((subtopic)=>String(subtopic.parentId)===item.topicId).map((subtopic)=><SelectItem key={subtopic.id} value={String(subtopic.id)}>{subtopic.name}</SelectItem>)}</SelectContent></Select>
            <Input type="number" min={1} max={100} value={item.quantity} onChange={(event) => changeAllocation(item.key, "quantity", event.target.value)} aria-label={B.quantity} />
            <Button type="button" variant="ghost" size="icon" aria-label={B.removeBlock} disabled={allocations.length === 1} onClick={() => setAllocations((current) => current.filter((row) => row.key !== item.key))}><Trash2 /></Button>
          </div>)}</div>
          <Button variant="outline" onClick={addAllocation}><Plus /> {B.addSubject}</Button>
          <p className="text-sm text-muted-foreground">{B.requested} <strong>{allocations.reduce((n,item)=>n+(Number(item.quantity)||0),0)}</strong> {B.requestedHint}</p>
          </>}

          <div className="sim-time-settings"><div><Label className="mb-2">{B.timer}</Label><Select value={timerMode} onValueChange={setTimerMode}><SelectTrigger className="w-full" aria-label={B.timer}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Sem cronômetro">{B.noTimer}</SelectItem><SelectItem value="Crescente">{B.countUp}</SelectItem><SelectItem value="Tempo limite">{B.timeLimit}</SelectItem></SelectContent></Select></div>{timerMode === "Tempo limite" ? <><div><Label className="mb-2">{B.hours}</Label><Input aria-label={B.hours} type="number" min={0} max={23} value={hours} onChange={(event) => setHours(event.target.value)} /></div><div><Label className="mb-2">{B.minutes}</Label><Input aria-label={B.minutes} type="number" min={0} max={59} value={minutes} onChange={(event) => setMinutes(event.target.value)} /></div></> : null}</div>
        </div></section>

        <details className="sim-filter-panel" open><summary>{B.filters}</summary><div className="space-y-4">
          <div><Label className="mb-2">{B.source}</Label><Select value={filters.sourceMode} onValueChange={(value) => setFilters((current) => ({ ...current, sourceMode: value }))}><SelectTrigger className="w-full" aria-label={B.source}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="official">{B.officialOnly}</SelectItem><SelectItem value="official-external">{B.officialExternal}</SelectItem><SelectItem value="all">{B.allSources}</SelectItem></SelectContent></Select></div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <CatalogMultiFilter label={C.boards} items={catalog?.boards||[]} selected={filters.boardIds} onChange={(ids)=>setFilters((current)=>({...current,boardIds:ids}))}/>
            <CatalogMultiFilter label={C.organizations} items={catalog?.organizations||[]} selected={filters.organizationIds} onChange={(ids)=>setFilters((current)=>({...current,organizationIds:ids}))}/>
            <CatalogMultiFilter label={C.contests} items={catalog?.contests||[]} selected={filters.contestIds} onChange={(ids)=>setFilters((current)=>({...current,contestIds:ids}))}/>
            <CatalogMultiFilter label={C.roles} items={catalog?.roles||[]} selected={filters.roleIds} onChange={(ids)=>setFilters((current)=>({...current,roleIds:ids}))}/>
            <CatalogMultiFilter label={C.difficulties} items={catalog?.difficulties||[]} selected={filters.difficultyIds} onChange={(ids)=>setFilters((current)=>({...current,difficultyIds:ids}))}/>
            <CatalogMultiFilter label={C.years} items={(catalog?.years||[]).map((year)=>({id:year,name:String(year)}))} selected={filters.years} onChange={(ids)=>setFilters((current)=>({...current,years:ids}))} empty={t.filters.noYears}/>
          </div>
          <div className="sm:max-w-xs"><Label className="mb-2">{t.attemptHistory.label}</Label><Select value={historyOf(filters)} onValueChange={(value) => setFilters((current) => ({ ...current, neverAnswered: value === "unanswered", answeredOnly: value === "answered" }))}><SelectTrigger className="w-full" aria-label={t.attemptHistory.label}><SelectValue /></SelectTrigger><SelectContent>{ATTEMPT_HISTORIES.map((value) => <SelectItem key={value} value={value}>{t.attemptHistory[value]}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid gap-2 sm:grid-cols-2">{[
            ["previouslyWrong", B.previouslyWrong], ["markedReview", B.markedReview], ["withComment", B.withComment], ["classifiedOnly", B.classifiedOnly], ["excludeAnnulled", B.excludeAnnulled],
          ].map(([key, label]) => <label key={key} className="flex items-center gap-3 py-2 text-sm"><Checkbox checked={Boolean(filters[key as keyof typeof filters])} onCheckedChange={(checked) => setFilters((current) => ({ ...current, [key]: checked === true }))} /><span>{label}</span></label>)}</div>

        </div></details>
      </div>
      <div className="sim-create-bar"><p>{B.availabilityNote}</p>          <Button size="lg" className="sim-create-button" disabled={working || (creationMode==="automatic"&&(!allDisciplines&&!automaticIds.length || !Number.isSafeInteger(Number(automaticQuantity)) || Number(automaticQuantity)<1 || Number(automaticQuantity)>100))} onClick={() => createSimulation(false)}>{working ? B.checking : B.create} <ArrowRight /></Button></div>

      {insufficient.length ? <section className="sim-insufficient" role="status"><header className="sim-section-heading"><h2>{B.insufficient}</h2></header><div><div className="space-y-2">{insufficient.map((item,index) => <div key={`${item.disciplineId}-${item.topicId||0}-${index}`} className="flex flex-wrap justify-between gap-2 rounded-xl bg-muted p-3 text-sm"><span>{item.disciplineName}{item.topicId?` · ${topics.find((topic)=>topic.id===item.topicId)?.name||B.topicFallback}`:""}{item.subtopicId?` · ${subtopics.find((sub)=>sub.id===item.subtopicId)?.name||B.subtopicFallback}`:""}</span><span>{B.requestedValue} <strong>{item.quantity}</strong> · {B.availableValue} <strong>{item.available}</strong></span></div>)}</div><div className="mt-5 flex flex-wrap gap-2">{creationMode==="automatic"&&totalAvailable&&totalAvailable>0?<Button disabled={working} onClick={()=>{setAutomaticQuantity(String(totalAvailable));setInsufficient([]);}}>{B.reduceTo(totalAvailable)}</Button>:null}{creationMode==="custom"?<Button disabled={working} onClick={()=>{setAllocations((current)=>{const next=current.map((item)=>{const match=insufficient.find((entry)=>entry.disciplineId===Number(item.disciplineId)&&(entry.topicId||null)===(Number(item.topicId)||null)&&(entry.subtopicId||null)===(Number(item.subtopicId)||null));return match?{...item,quantity:String(match.available)}:item;}).filter((item)=>Number(item.quantity)>0);if(!next.length){toast.warning(B.noBlockAvailable);return current;}return next;});setInsufficient([]);}}>{B.reduceBlocks}</Button>:null}<Button variant="outline" disabled={working} onClick={() => setInsufficient([])}>{B.changeFilters}</Button>{filters.neverAnswered ? <Button variant="secondary" disabled={working} onClick={() => createSimulation(false, true)}>{B.includeAnswered}</Button> : null}</div></div></section> : null}

      <section className="sim-recents"><header className="sim-section-heading"><h2>{B.recent}</h2><Button variant="ghost" size="sm" asChild><a href="/mock-exams/history">{B.viewAll} <ArrowRight /></a></Button></header><div className="sim-recent-list">{simulations.length ? simulations.map((simulation) => <a key={simulation.id} href={`/mock-exams/${simulation.id}`} className="sim-recent-link control-focus"><div className="min-w-0 flex-1"><p className="font-medium">{simulation.title || B.fallbackTitle(simulation.id)}</p><p className="text-xs text-muted-foreground">{B.recentDetail(simulation.totalQuestions, String(simulation.answeredCount ?? "—"))}</p></div><span className="sim-status">{enumLabel(t, "simulationStatus", simulation.status)}</span>{simulation.status === "Finalizado" ? <strong>{formatPercent(simulation.grossPercent)}</strong> : null}</a>) : <p className="py-8 text-center text-sm text-muted-foreground">{B.none}</p>}</div></section>
    </div>
  );
}
