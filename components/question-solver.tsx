"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Flag,
  Pencil,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeading } from "@/components/page-heading";
import { CatalogMultiFilter } from "@/components/catalog-multi-filter";
import { FilterSearchInput } from "@/components/filter-search-input";
import { filterKeepingSelected, searchTerms } from "@/lib/settings-search";
import { addMultiFilter } from "@/lib/catalog-selection";
import { getMeta } from "@/lib/client-meta";
import { MediaGallery } from "@/components/media-gallery";
import { QuestionDeleteDialog } from "@/components/question-delete-dialog";
import { ReadingSettings, useReadingPreferences } from "@/components/reading-settings";
import { readingCssVars } from "@/lib/reading-preferences";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Discipline, ManagedEntity, MetaCatalog, Question, Topic } from "@/lib/types";

type AnswerResult = {
  attempt: {
    selectedOption: string | null;
    confidence: string;
    result: string;
    isCorrect: boolean | null;
  };
  answerKey: string | null;
  comment: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
};

export function QuestionSolver() {
  const readingPreferences = useReadingPreferences();
  const searchParams = useSearchParams();
  const requestedIds = searchParams.get("ids") || "";
  const sessionType = searchParams.get("mode") === "Caderno"
    ? "Caderno"
    : searchParams.get("mode") === "Revisão recomendada"
      ? "Revisão recomendada"
      : "Estudo";
  const autoStart = searchParams.get("autostart") === "1";
  const autoStarted = useRef(false);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subtopics, setSubtopics] = useState<ManagedEntity[]>([]);
  const [catalog,setCatalog]=useState<MetaCatalog|null>(null);
  const [boardIds,setBoardIds]=useState<number[]>([]);
  const [organizationIds,setOrganizationIds]=useState<number[]>([]);
  const [contestIds,setContestIds]=useState<number[]>([]);
  const [roleIds,setRoleIds]=useState<number[]>([]);
  const [difficultyIds,setDifficultyIds]=useState<number[]>([]);
  const [years,setYears]=useState<number[]>([]);
  const [disciplineMode, setDisciplineMode] = useState<"all"|"custom">("all");
  const [disciplineIds, setDisciplineIds] = useState<number[]>([]);
  const [topicIds, setTopicIds] = useState<number[]>([]);
  const [subtopicIds, setSubtopicIds] = useState<number[]>([]);
  const [sessionIds, setSessionIds] = useState("");
  const [available, setAvailable] = useState<number|null>(null);
  // Busca de questões (enunciado, texto-base ou #ID): o texto digitado vai direto para a sessão;
  // a contagem prévia espera uma pausa na digitação para não consultar a cada tecla.
  const [questionSearch, setQuestionSearch] = useState("");
  const [countedSearch, setCountedSearch] = useState("");
  const [disciplineSearch, setDisciplineSearch] = useState("");
  const [topicSearch, setTopicSearch] = useState("");
  const [subtopicSearch, setSubtopicSearch] = useState("");
  const [viewMode, setViewMode] = useState<"single"|"continuous">("single");
  const [continuousQuestions, setContinuousQuestions] = useState<Question[]>([]);
  const [continuousDone, setContinuousDone] = useState(false);
  const sentinel = useRef<HTMLDivElement|null>(null);
  const [quantity, setQuantity] = useState(searchParams.get("quantity") || "10");
  const [reviewOnly, setReviewOnly] = useState(searchParams.get("review") === "1" || Boolean(requestedIds));
  const [officialOnly, setOfficialOnly] = useState(false);
  const [commentFilter, setCommentFilter] = useState("all");
  const [sessionStarted, setSessionStarted] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [seenIds, setSeenIds] = useState<number[]>([]);
  const [selectedOption, setSelectedOption] = useState("");
  const [confidence, setConfidence] = useState("Seguro");
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [loading, setLoading] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  // Exclusão durante o estudo: questões removidas saem do total da sessão; o resultado de cada
  // questão respondida é lembrado para desfazer seu efeito no placar.
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const outcomes = useRef(new Map<number, boolean>());

  useEffect(() => {
    getMeta()
      .then((payload) => {
        setDisciplines(payload.disciplines);
        setTopics(payload.topics || []);
        setSubtopics(payload.subtopics || []);
        setCatalog(payload);
      })
      .catch((reason) => setError(reason.message || "Não foi possível carregar os filtros."));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setCountedSearch(questionSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [questionSearch]);

  useEffect(() => {
    if (sessionStarted || (disciplineMode === "custom" && !disciplineIds.length && !requestedIds)) return;
    const controller = new AbortController();
    const params = filters([], true);
    fetch(`/api/questions?${params}`, {cache:"no-store",signal:controller.signal}).then(async(response)=>{
      const payload=await response.json() as {error?:string;total?:number}; if(!response.ok)throw new Error(payload.error);
      setAvailable(Number(payload.total)||0);setError("");
    }).catch((reason)=>{if(!controller.signal.aborted)setError(reason.message||"Não foi possível contar as questões.");});
    return ()=>controller.abort();
  // Os filtros são lidos na função abaixo, somente enquanto a configuração está aberta.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStarted, disciplineMode, disciplineIds, topicIds, subtopicIds, boardIds, organizationIds, contestIds, roleIds, difficultyIds, years, reviewOnly, officialOnly, commentFilter, requestedIds, countedSearch]);

  useEffect(() => {
    if (!autoStart || autoStarted.current || sessionStarted) return;
    autoStarted.current = true;
    void startSession();
  // A fila é definida pela URL no primeiro carregamento.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, sessionStarted]);

  const answered = seenIds.length;
  const queuedTotal = (requestedIds || sessionIds).split(",").filter(Boolean).length;
  const total = sessionStarted ? Math.max(0, (queuedTotal || Number(quantity)) - removedIds.length) : Number(quantity);
  const progress = total ? Math.min((answered / total) * 100, 100) : 0;
  const activeDisciplineIds=disciplineMode==="all"?disciplines.map((entry)=>entry.id):disciplineIds;
  const selectedTopics=topics.filter((topic)=>activeDisciplineIds.includes(topic.disciplineId));
  const selectedSubtopics=subtopics.filter((subtopic)=>topicIds.includes(Number(subtopic.parentId)));
  const disciplineName=(id:number)=>disciplines.find((entry)=>entry.id===id)?.name;
  const disciplineChoices=filterKeepingSelected(disciplines,disciplineSearch,(entry)=>[entry.name],disciplineIds);
  const topicChoices=filterKeepingSelected(selectedTopics,topicSearch,(topic)=>[topic.name,disciplineName(topic.disciplineId)],topicIds);
  const subtopicChoices=filterKeepingSelected(selectedSubtopics,subtopicSearch,(entry)=>[entry.name,entry.parentName,topics.find((topic)=>topic.id===Number(entry.parentId))?.name],subtopicIds);
  const searchingQuestions=searchTerms(questionSearch).length>0;
  function filters(excluded: number[], count = false, batch = false, queue = sessionIds) {
    const params=new URLSearchParams({random:"1"});
    if(count)params.set("count","1");
    if(batch){params.set("batch","1");params.set("pageSize",String(Math.min(10,total)));}
    if (!requestedIds) {
      params.set("disciplineIds",disciplineMode==="all"?"":disciplineIds.join(","));
      if(topicIds.length)params.set("topicIds",topicIds.join(","));
      if(subtopicIds.length)params.set("subtopicIds",subtopicIds.join(","));
    }
    if(questionSearch.trim())params.set("q",questionSearch.trim());
    if(reviewOnly)params.set("review","1");
    if(officialOnly)params.set("sourceType","Oficial");
    if(commentFilter!=="all")params.set("comment",commentFilter);
    addMultiFilter(params,"boardIds",boardIds);
    addMultiFilter(params,"organizationIds",organizationIds);
    addMultiFilter(params,"contestIds",contestIds);
    addMultiFilter(params,"roleIds",roleIds);
    addMultiFilter(params,"difficultyIds",difficultyIds);
    addMultiFilter(params,"years",years);
    if(requestedIds || queue)params.set("ids",requestedIds || queue);
    if(excluded.length)params.set("exclude",excluded.join(","));
    return params;
  }
  async function loadNext(excluded: number[], queue = sessionIds) {
    setLoading(true);
    setError("");
    setQuestion(null);
    setResult(null);
    setSelectedOption("");
    setConfidence("Seguro");
    try {
      const params=filters(excluded,false,false,queue);
      const response = await fetch(`/api/questions?${params}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      if (!payload.question) {
        setFinished(true);
        return;
      }
      setQuestion(payload.question);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar a questão.");
    } finally {
      setLoading(false);
    }
  }

  async function loadContinuous(excluded: number[], queue = sessionIds) {
    if (loading || continuousDone) return;
    setLoading(true);
    try {
      const response=await fetch(`/api/questions?${filters(excluded,false,true,queue)}`,{cache:"no-store"});
      const payload=await response.json() as {questions?:Question[];error?:string};
      if(!response.ok)throw new Error(payload.error);
      const next=(payload.questions||[]).filter((item)=>!excluded.includes(item.id));
      setContinuousQuestions((current)=>[...current,...next]);
      if(next.length===0 || excluded.length+next.length>=total)setContinuousDone(true);
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível carregar mais questões.");}
    finally{setLoading(false);}
  }

  useEffect(()=>{
    const node=sentinel.current;
    if(!sessionStarted || viewMode!=="continuous" || !node || loading || continuousDone || continuousQuestions.length>=total)return;
    const observer=new IntersectionObserver((entries)=>{
      if(entries.some((entry)=>entry.isIntersecting)){
        observer.disconnect();
        void loadContinuous(continuousQuestions.map((item)=>item.id));
      }
    },{rootMargin:"300px"});
    observer.observe(node);
    return ()=>observer.disconnect();
  // A lista e a função de carga são intencionalmente derivadas do estado atual.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[sessionStarted,viewMode,loading,continuousDone,continuousQuestions,total]);

  async function startSession() {
    if (available===0 && searchingQuestions) {setError("Nenhuma questão encontrada para a busca. Ajuste ou limpe a busca.");return;}
    if ((!requestedIds && (available===null || (disciplineMode==="custom"&&!disciplineIds.length))) || available===0) {setError("Escolha disciplinas com questões disponíveis.");return;}
    if (!requestedIds && available!==null && Number(quantity)>available) {setError(`Existem apenas ${available} questões compatíveis. Reduza a quantidade ou altere os filtros.`);return;}
    let queue=requestedIds;
    if (!queue) {
      setLoading(true);
      try {
        const params=filters([]);
        params.set("session","1");params.set("quantity",quantity);
        const response=await fetch(`/api/questions?${params}`,{cache:"no-store"});
        const payload=await response.json() as {ids?:number[];error?:string};
        if(!response.ok||!payload.ids?.length)throw new Error(payload.error||"Não foi possível montar a sessão.");
        queue=payload.ids.join(",");setSessionIds(queue);
      }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível montar a sessão.");setLoading(false);return;}
      setLoading(false);
    }
    setSessionStarted(true);
    setSeenIds([]);
    setRemovedIds([]);outcomes.current.clear();
    setCorrect(0);
    setWrong(0);
    setFinished(false);
    if(viewMode==="continuous"){
      setContinuousQuestions([]);setContinuousDone(false);await loadContinuous([],queue);
    } else await loadNext([],queue);
  }

  async function submitAnswer(blank = false) {
    if (!question) return;
    if (!blank && !selectedOption) {
      toast.warning("Selecione uma alternativa ou marque em branco.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/attempts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          questionId: question.id,
          selectedOption: blank ? null : selectedOption,
          confidence: blank ? "Branco" : confidence,
          sessionType,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setResult(payload);
      setSeenIds((current) => [...current, question.id]);
      outcomes.current.set(question.id, Boolean((payload as AnswerResult).attempt.isCorrect));
      if (payload.attempt.isCorrect) setCorrect((value) => value + 1);
      else setWrong((value) => value + 1);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível registrar a resposta.");
    } finally {
      setLoading(false);
    }
  }

  async function nextQuestion() {
    const nextSeen = seenIds;
    if (nextSeen.length >= total) {
      setFinished(true);
      setQuestion(null);
      return;
    }
    await loadNext(nextSeen);
  }

  async function questionDeleted(id: number) {
    setDeletingId(null);
    window.dispatchEvent(new Event("bank-meta-changed"));
    // A tentativa da questão excluída também foi apagada: ela sai do placar e do total.
    if (outcomes.current.has(id)) {
      if (outcomes.current.get(id)) setCorrect((value) => Math.max(0, value - 1));
      else setWrong((value) => Math.max(0, value - 1));
      outcomes.current.delete(id);
    }
    const remainingSeen = seenIds.filter((seen) => seen !== id);
    const remainingTotal = Math.max(0, total - 1);
    setSeenIds(remainingSeen);
    setRemovedIds((ids) => [...ids, id]);
    if (viewMode === "continuous") {
      const remaining = continuousQuestions.filter((item) => item.id !== id);
      setContinuousQuestions(remaining);
      if (!remaining.length && (continuousDone || remainingTotal === 0)) setFinished(true);
      return;
    }
    if (question?.id !== id) return;
    if (remainingSeen.length >= remainingTotal) { setFinished(true); setQuestion(null); return; }
    await loadNext([...remainingSeen, id]);
  }

  function reset() {
    setSessionStarted(false);
    setRemovedIds([]);outcomes.current.clear();
    setSessionIds("");
    setQuestion(null);
    setSeenIds([]);
    setResult(null);
    setFinished(false);
    setCorrect(0);
    setWrong(0);
    setContinuousQuestions([]);setContinuousDone(false);
  }

  if (!sessionStarted) {
    return (
      <div className="solver-setup">
        <PageHeading
          eyebrow={sessionType === "Estudo" ? "Sessão de estudo" : sessionType}
          title={sessionType === "Estudo" ? "Resolver questões" : "Revisar questões"}
          description="Selecione o conteúdo e configure sua sessão. A correção aparece após confirmar a resposta."
        />
        {error ? <Alert variant="destructive" className="mb-6"><CircleAlert /><AlertTitle>Filtros indisponíveis</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
        <section className="solver-configuration" aria-labelledby="solver-content-title">
          <header className="solver-section-heading">
            <h2 id="solver-content-title">Conteúdo da sessão</h2>
            <p>Questões elegíveis conforme os filtros selecionados.</p>
          </header>
          <div className="solver-question-search" role="search">
            <Label htmlFor="solver-question-search">Buscar questões (opcional)</Label>
            <FilterSearchInput id="solver-question-search" label="questões por enunciado, texto-base ou ID" value={questionSearch} placeholder="Trecho do enunciado, do texto-base ou #ID"
              onChange={(value)=>{setQuestionSearch(value);setAvailable(null);setError("");}} />
            <p className="text-xs text-muted-foreground">Ignora acentos e maiúsculas; todas as palavras precisam aparecer. A busca vale para a contagem e para a sessão.</p>
          </div>
          <div className="solver-content-grid">
            <fieldset className="solver-disciplines min-w-0 space-y-2">
              <legend className="mb-2 text-sm font-medium">Disciplinas</legend>
              <label className="flex items-center gap-2"><input type="radio" name="study-disciplines" checked={disciplineMode==="all"} onChange={()=>{setDisciplineMode("all");setDisciplineIds([]);setTopicIds([]);setSubtopicIds([]);setAvailable(null);}} /> Todas as disciplinas ativas</label>
              <label className="flex items-center gap-2"><input type="radio" name="study-disciplines" checked={disciplineMode==="custom"} onChange={()=>{setDisciplineMode("custom");setAvailable(null);}} /> Escolher disciplinas</label>
              {disciplineMode==="custom"&&disciplines.length?<FilterSearchInput label="disciplinas" value={disciplineSearch} onChange={setDisciplineSearch}/>:null}
              {disciplineMode==="custom"?<div className="solver-choice-list solver-discipline-list">{disciplineChoices.visible.map((entry)=><label key={entry.id} className="flex min-w-0 items-center gap-2 text-sm"><Checkbox checked={disciplineIds.includes(entry.id)} onCheckedChange={(checked)=>{const next=checked===true?[...disciplineIds,entry.id]:disciplineIds.filter((id)=>id!==entry.id);setDisciplineIds(next);setAvailable(null);const valid=topics.filter((topic)=>next.includes(topic.disciplineId)).map((topic)=>topic.id);setTopicIds((current)=>current.filter((id)=>valid.includes(id)));setSubtopicIds((current)=>current.filter((id)=>subtopics.some((sub)=>sub.id===id&&valid.includes(Number(sub.parentId)))));}}/><span className="min-w-0 break-words">{entry.name}</span></label>)}{disciplineSearch.trim()&&!disciplineChoices.matches?<NoChoice query={disciplineSearch}/>:null}<div className="solver-selection-actions"><Button size="sm" variant="outline" onClick={()=>{setDisciplineIds(disciplines.map((entry)=>entry.id));setAvailable(null);}}>Selecionar todas</Button><Button size="sm" variant="ghost" onClick={()=>{setDisciplineIds([]);setTopicIds([]);setSubtopicIds([]);setAvailable(null);}}>Limpar seleção</Button></div></div>:null}
            </fieldset>
            <fieldset className="min-w-0 space-y-2"><legend className="text-sm font-medium">Assuntos (opcional)</legend>
              {selectedTopics.length?<FilterSearchInput label="assuntos" value={topicSearch} onChange={setTopicSearch}/>:null}
              {selectedTopics.length?<div className="solver-choice-list">{topicChoices.visible.map((topic)=><label key={topic.id} className="flex items-center gap-2 text-sm"><Checkbox checked={topicIds.includes(topic.id)} onCheckedChange={(checked)=>{setTopicIds((current)=>checked===true?[...current,topic.id]:current.filter((id)=>id!==topic.id));setAvailable(null);if(checked!==true)setSubtopicIds((current)=>current.filter((id)=>!subtopics.some((sub)=>sub.id===id&&Number(sub.parentId)===topic.id)));}}/>{disciplineName(topic.disciplineId)} · {topic.name}</label>)}{topicSearch.trim()&&!topicChoices.matches?<NoChoice query={topicSearch}/>:null}</div>:<p className="text-sm text-muted-foreground">Nenhum assunto cadastrado para a seleção.</p>}
            </fieldset>
            <fieldset className="min-w-0 space-y-2"><legend className="text-sm font-medium">Subassuntos (opcional)</legend>
              {selectedSubtopics.length?<FilterSearchInput label="subassuntos" value={subtopicSearch} onChange={setSubtopicSearch}/>:null}
              {selectedSubtopics.length?<div className="solver-choice-list">{subtopicChoices.visible.map((entry)=><label key={entry.id} className="flex items-center gap-2 text-sm"><Checkbox checked={subtopicIds.includes(entry.id)} onCheckedChange={(checked)=>{setSubtopicIds((current)=>checked===true?[...current,entry.id]:current.filter((id)=>id!==entry.id));setAvailable(null);}}/>{entry.name}</label>)}{subtopicSearch.trim()&&!subtopicChoices.matches?<NoChoice query={subtopicSearch}/>:null}</div>:<p className="text-sm text-muted-foreground">Selecione um assunto para filtrar subassuntos.</p>}
            </fieldset>
          </div>
        </section>
        <details className="solver-optional">
          <summary>Restrições opcionais <span>{boardIds.length || organizationIds.length || contestIds.length || roleIds.length || difficultyIds.length || years.length || reviewOnly || officialOnly || commentFilter!=="all" ? "Com filtros selecionados" : "Bancas, órgãos, concursos, cargos, dificuldades, anos e revisão"}</span></summary>
          <div className="solver-optional-content">
            <div className="solver-catalog-grid">
              <CatalogMultiFilter label="Bancas" items={catalog?.boards||[]} selected={boardIds} onChange={(ids)=>{setBoardIds(ids);setAvailable(null);}}/>
              <CatalogMultiFilter label="Órgãos" items={catalog?.organizations||[]} selected={organizationIds} onChange={(ids)=>{setOrganizationIds(ids);setAvailable(null);}}/>
              <CatalogMultiFilter label="Concursos" items={catalog?.contests||[]} selected={contestIds} onChange={(ids)=>{setContestIds(ids);setAvailable(null);}}/>
              <CatalogMultiFilter label="Cargos" items={catalog?.roles||[]} selected={roleIds} onChange={(ids)=>{setRoleIds(ids);setAvailable(null);}}/>
              <CatalogMultiFilter label="Dificuldades" items={catalog?.difficulties||[]} selected={difficultyIds} onChange={(ids)=>{setDifficultyIds(ids);setAvailable(null);}}/>
              <CatalogMultiFilter label="Anos" items={(catalog?.years||[]).map((year)=>({id:year,name:String(year)}))} selected={years} onChange={(ids)=>{setYears(ids);setAvailable(null);}}/>
            </div>
            <div className="solver-restriction-grid">
            <div>
              <Label className="mb-2">Comentário</Label>
              <Select value={commentFilter} onValueChange={(value)=>{setCommentFilter(value);setAvailable(null);}}>
                <SelectTrigger className="w-full" aria-label="Comentário"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="with">Com comentário</SelectItem>
                  <SelectItem value="without">Sem comentário</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="solver-restriction">
              <Checkbox checked={reviewOnly} onCheckedChange={(checked) => {setReviewOnly(checked === true);setAvailable(null);}} />
              <span><strong className="block">Já erradas, dúvidas e chutes</strong><span className="text-muted-foreground">Usa o critério de revisão existente.</span></span>
            </label>
            <label className="solver-restriction">
              <Checkbox checked={officialOnly} onCheckedChange={(checked) => {setOfficialOnly(checked === true);setAvailable(null);}} />
              <span><strong className="block">Apenas oficiais</strong><span className="text-muted-foreground">Exclui questões manuais e de IA.</span></span>
            </label>
            </div>
          </div>
        </details>
        <section className="solver-preferences" aria-labelledby="solver-preferences-title">
          <header className="solver-section-heading"><h2 id="solver-preferences-title">Preferências da sessão</h2></header>
          <div className="solver-preferences-grid">
            <div>
              <Label className="mb-2">Visualização</Label>
              <Select value={viewMode} onValueChange={(value)=>setViewMode(value as "single"|"continuous")}>
                <SelectTrigger className="w-full" aria-label="Visualização"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="single">Uma questão por vez</SelectItem><SelectItem value="continuous">Lista contínua</SelectItem></SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-2">Quantidade</Label>
              <Input aria-label="Quantidade de questões" type="number" min={1} max={100} value={quantity} onChange={(event)=>setQuantity(event.target.value)} />
            </div>
          </div>
        </section>
          <div className="solver-start-bar">
            <span role="status" aria-live="polite" className="text-sm text-muted-foreground">{available===null?"Escolha os filtros para consultar a disponibilidade.":`${available} ${available===1?"questão disponível":"questões disponíveis"}${searchingQuestions?" para a busca":""}`}{available!==null&&Number(quantity)>available?<span className="block text-[var(--warning)]">Reduza a quantidade ou altere os filtros. <Button size="sm" variant="link" onClick={()=>setQuantity(String(available))}>Usar {available}</Button></span>:null}</span>
            <Button size="lg" className="ml-auto" onClick={startSession} disabled={Boolean(error) || loading || !Number.isSafeInteger(Number(quantity)) || Number(quantity)<1 || Number(quantity)>100 || (!requestedIds&&(available===null || (disciplineMode==="custom"&&!disciplineIds.length) || Number(quantity)>available)) || available===0}>
              Iniciar questões <ArrowRight />
            </Button>
          </div>
      </div>
    );
  }

  if (finished) {
    return (
      <SessionFinished
        answered={answered}
        correct={correct}
        onReset={reset}
      />
    );
  }

  return (
    <div className="study-page question-reading" data-solver-session="" style={readingCssVars(readingPreferences)}>
      <h1 className="solver-session-title">{sessionType === "Estudo" ? "Sessão de estudo" : sessionType}</h1>
      <div className="solver-session-toolbar">
        <div className="min-w-0 basis-[220px] flex-1">
          <div className="mb-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
            <span>{viewMode==="continuous"?`${answered} de ${total} respondidas`:`Questão ${Math.min(answered + (result ? 0 : 1), total)} de ${total}`}</span>
            <span>{correct} acertos · {wrong} erros</span>
          </div>
          <Progress value={progress} aria-label="Progresso da sessão" className="solver-progress" />
        </div>
        <ReadingSettings />
        <Button variant="outline" onClick={reset}><RotateCcw /> Encerrar</Button>
      </div>

      {viewMode==="continuous" ? <div className="space-y-6">
        {error?<Alert variant="destructive"><CircleAlert/><AlertTitle>Não foi possível continuar</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>:null}
        {continuousQuestions.map((item,index)=><ContinuousStudyCard key={item.id} question={item} index={index} sessionType={sessionType} onDelete={()=>setDeletingId(item.id)} onAnswered={(isCorrect)=>{
          setSeenIds((ids)=>ids.includes(item.id)?ids:[...ids,item.id]);
          outcomes.current.set(item.id,isCorrect);
          if(isCorrect)setCorrect((value)=>value+1);else setWrong((value)=>value+1);
        }}/>) }
        {!continuousDone && continuousQuestions.length<total?<div ref={sentinel} className="py-5 text-center text-sm text-muted-foreground">{loading?"Carregando mais questões...":"Mais questões ao rolar"}</div>:null}
        {continuousQuestions.length ? <Button variant="outline" onClick={()=>setFinished(true)}>Encerrar estudo</Button> : loading?<SolverLoading />:null}
      </div> : loading && !question ? <SolverLoading /> : error ? (
        <Alert variant="destructive"><CircleAlert /><AlertTitle>Não foi possível continuar</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
      ) : question ? (
        <Card className="solver-question study-sheet">
          <CardHeader className="solver-question-meta"><SolverMetadata question={question} /><SolverQuestionTools questionId={question.id} onDelete={() => setDeletingId(question.id)} /></CardHeader>
          <CardContent className="solver-question-content space-y-6">
            {question.baseTextContent ? (
              <section className="study-base">
                <h2 className="mb-3 text-sm font-semibold">{question.baseTextTitle || "Texto-base"}</h2>
                <p className="study-prose">{question.baseTextContent}</p>
                <MediaGallery images={question.baseTextImages} label="Imagens do texto-base" />
              </section>
            ) : null}
            <p className="study-prose font-medium">{question.statement}</p>
            <MediaGallery images={question.images} label="Imagens da questão" />
            <RadioGroup aria-label="Alternativas" value={selectedOption} onValueChange={setSelectedOption} disabled={Boolean(result)} className="gap-3">
              {question.options?.map((option) => {
                const correctOption = result && result.answerKey === option.label;
                const selectedWrong = result && selectedOption === option.label && !correctOption;
                return (
                  <label
                    key={option.label}
                    data-answer-state={correctOption ? "correct" : selectedWrong ? "incorrect" : selectedOption === option.label ? "selected" : "normal"}
                    data-confirmed={Boolean(result)}
                    className={`answer-option ${
                      correctOption ? "tone-success" : selectedWrong ? "tone-error" : selectedOption === option.label ? "border-primary bg-secondary" : "hover:border-primary/40 hover:bg-muted/35"
                    }`}
                  >
                    <RadioGroupItem value={option.label} className="mt-1 shrink-0" />
                    <span className="answer-marker font-semibold">{option.label})</span>
                    <span className="answer-content">{option.content}</span>
                    {correctOption ? <span className="answer-label inline-flex items-center gap-1"><CheckCircle2 className="size-4"/>Correta</span> : selectedWrong ? <span className="answer-label inline-flex items-center gap-1"><XCircle className="size-4"/>Sua resposta</span> : null}
                  </label>
                );
              })}
            </RadioGroup>

            {!result ? (
              <div className="border-t pt-5">
                <Label className="mb-3 block">Qual é sua certeza?</Label>
                <RadioGroup aria-label="Grau de certeza" value={confidence} onValueChange={setConfidence} className="solver-confidence confidence-options">
                  {[
                    ["Seguro", "C", "Tenho convicção"],
                    ["Dúvida", "C?", "Fiquei entre opções"],
                    ["Chute", "C*", "Não soube resolver"],
                  ].map(([value, , detail]) => (
                    <label key={value} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${confidence === value ? "border-primary bg-secondary" : "bg-card"}`}>
                      <RadioGroupItem value={value} className="mt-1" />
                      <span><strong className="block">{value}</strong><span className="text-xs text-muted-foreground">{detail}</span></span>
                    </label>
                  ))}
                </RadioGroup>
              </div>
            ) : (
              <Correction key={question.id} result={result} />
            )}
          </CardContent>
          <CardFooter className="solver-question-actions">
            {!result ? (
              <>
                <Button variant="ghost" onClick={() => submitAnswer(true)} disabled={loading}>Deixar em branco</Button>
                <Button onClick={() => submitAnswer(false)} disabled={loading || !selectedOption}>Confirmar resposta</Button>
              </>
            ) : (
              <Button className="ml-auto" onClick={nextQuestion}>Próxima questão <ArrowRight /></Button>
            )}
          </CardFooter>
        </Card>
      ) : null}
      <QuestionDeleteDialog questionId={deletingId} onClose={() => setDeletingId(null)} onDeleted={(deleted) => questionDeleted(deleted.id)} />
    </div>
  );
}

/** Acesso discreto à edição e à exclusão da questão em estudo (ícones; rótulos visíveis em telas largas). */
function SolverQuestionTools({ questionId, onDelete }: { questionId: number; onDelete: () => void }) {
  return <CardAction className="solver-question-tools">
    <Button variant="ghost" size="sm" asChild><a href={`/questoes/${questionId}/editar`} aria-label={`Editar questão ${questionId}`} title="Editar questão"><Pencil /><span className="solver-tool-label">Editar</span></a></Button>
    <Button type="button" variant="ghost" size="sm" className="solver-tool-delete" aria-label={`Excluir questão ${questionId}`} title="Excluir questão" onClick={onDelete}><Trash2 /><span className="solver-tool-label">Excluir</span></Button>
  </CardAction>;
}

function ContinuousStudyCard({question,index,sessionType,onAnswered,onDelete}:{question:Question;index:number;sessionType:string;onAnswered:(correct:boolean)=>void;onDelete:()=>void}) {
  const [selectedOption,setSelectedOption]=useState("");
  const [confidence,setConfidence]=useState("Seguro");
  const [result,setResult]=useState<AnswerResult|null>(null);
  const [saving,setSaving]=useState(false);
  const savingGate=useRef(false);
  async function answer(blank=false) {
    if(savingGate.current||result||(!blank&&!selectedOption))return;
    savingGate.current=true;setSaving(true);
    try {
      const response=await fetch("/api/attempts",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({questionId:question.id,selectedOption:blank?null:selectedOption,confidence:blank?"Branco":confidence,sessionType})});
      const payload=await response.json() as AnswerResult & {error?:string};
      if(!response.ok)throw new Error(payload.error||"Não foi possível registrar a resposta.");
      setResult(payload);onAnswered(payload.attempt.isCorrect===true);
    }catch(reason){toast.error(reason instanceof Error?reason.message:"Não foi possível registrar a resposta.");}
    finally{savingGate.current=false;setSaving(false);}
  }
  return <Card className="solver-question study-sheet" id={`questao-${question.id}`}>
    <CardHeader className="solver-question-meta"><SolverMetadata question={question} index={index} /><SolverQuestionTools questionId={question.id} onDelete={onDelete} /></CardHeader>
    <CardContent className="solver-question-content space-y-6">
      {question.baseTextContent?<section className="study-base"><h2 className="mb-3 text-sm font-semibold">{question.baseTextTitle||"Texto-base"}</h2><p className="study-prose">{question.baseTextContent}</p><MediaGallery images={question.baseTextImages} label="Imagens do texto-base"/></section>:null}
      <p className="study-prose font-medium">{question.statement}</p>
      <MediaGallery images={question.images} label="Imagens da questão" />
      <RadioGroup aria-label="Alternativas" value={selectedOption} onValueChange={setSelectedOption} disabled={Boolean(result)||saving} className="gap-3">
        {question.options?.map((option)=>{
          const isCorrect=result?.answerKey===option.label;
          const isWrong=Boolean(result)&&selectedOption===option.label&&!isCorrect;
          return <label key={option.label} data-answer-state={isCorrect ? "correct" : isWrong ? "incorrect" : selectedOption===option.label ? "selected" : "normal"} data-confirmed={Boolean(result)} className={`answer-option ${isCorrect?"tone-success":isWrong?"tone-error":selectedOption===option.label?"border-primary bg-secondary":"hover:bg-muted/35"}`}>
            <RadioGroupItem value={option.label} className="mt-1 shrink-0"/><span className="answer-marker font-semibold">{option.label})</span><span className="answer-content">{option.content}</span>
            {isCorrect?<span className="answer-label">Correta</span>:isWrong?<span className="answer-label">Sua resposta</span>:null}
          </label>;
        })}
      </RadioGroup>
      {result?<Correction result={result}/>:<div className="border-t pt-5"><Label className="mb-3 block">Qual é sua certeza?</Label><RadioGroup aria-label="Grau de certeza" value={confidence} onValueChange={setConfidence} className="solver-confidence confidence-options">{["Seguro","Dúvida","Chute"].map((value)=><label key={value} className={`flex gap-3 rounded-xl border p-3 ${confidence===value?"border-primary bg-secondary":"bg-card"}`}><RadioGroupItem value={value}/><span>{value}</span></label>)}</RadioGroup></div>}
    </CardContent>
    {!result?<CardFooter className="solver-question-actions"><Button variant="ghost" disabled={saving} onClick={()=>answer(true)}>Deixar em branco</Button><Button disabled={saving||!selectedOption} onClick={()=>answer(false)}>Confirmar resposta</Button></CardFooter>:null}
  </Card>;
}

function Correction({ result }: { result: AnswerResult }) {
  const correct = result.attempt.isCorrect === true;
  const [commentOpen, setCommentOpen] = useState(false);
  return (
    <div className="solver-correction space-y-4">
      <Alert role="status" className={result.attempt.result === "BRANCO" || result.attempt.result === "SEM GABARITO" ? "tone-neutral" : ["ANULADA", "ACERTO COM DÚVIDA", "ACERTO POR CHUTE"].includes(result.attempt.result) ? "tone-warning" : correct ? "tone-success" : "tone-error"}>
        {result.attempt.result === "BRANCO" || result.attempt.result === "SEM GABARITO" ? <CircleAlert /> : correct ? <CheckCircle2 /> : <XCircle />}
        <AlertTitle>Resultado: {result.attempt.result}</AlertTitle>
        <AlertDescription>
          <p>Grau de certeza: <strong>{result.attempt.confidence}</strong></p>
          <p>Sua resposta: <strong>{result.attempt.selectedOption || "Em branco"}</strong></p>
          <p>Gabarito: <strong>{result.answerKey || "Não identificado"}</strong></p>
        </AlertDescription>
      </Alert>
      {result.comment ? <section className="study-comment">
        <Button variant="outline" aria-expanded={commentOpen} onClick={()=>setCommentOpen((open)=>!open)}>{commentOpen?"Ocultar comentário":"Ver comentário"}</Button>
        {commentOpen ? <div className="mt-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="font-bold tracking-wide">Comentário da questão</h2>
          <span className="solver-comment-meta">{result.commentOrigin}</span>
          <span className="solver-comment-meta">{result.commentReviewStatus}</span>
        </div>
        <p className="study-prose">{result.comment}</p>
        </div> : null}
      </section> : null}
    </div>
  );
}

function SessionFinished({ answered, correct, onReset }: { answered: number; correct: number; onReset: () => void }) {
  const accuracy = answered ? Math.round((correct / answered) * 100) : 0;
  return (
    <Card className="solver-finished mx-auto max-w-2xl text-center shadow-none">
      <CardContent className="flex flex-col items-center py-12">
        <span className="grid size-16 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Flag className="size-8" /></span>
        <h1 className="mt-5 text-2xl font-bold">Sessão concluída</h1>
        <p className="mt-2 text-muted-foreground">Consulte as tentativas registradas no histórico.</p>
        <div className="mt-8 grid w-full grid-cols-3 divide-x rounded-lg border bg-muted/25 py-5">
          <div><strong className="block text-2xl">{answered}</strong><span className="text-xs text-muted-foreground">Respondidas</span></div>
          <div><strong className="block text-2xl text-[var(--success)]">{correct}</strong><span className="text-xs text-muted-foreground">Acertos</span></div>
          <div><strong className="block text-2xl">{accuracy}%</strong><span className="text-xs text-muted-foreground">Aproveitamento</span></div>
        </div>
        <div className="mt-7 flex gap-3">
          <Button variant="outline" onClick={onReset}><RotateCcw /> Nova sessão</Button>
          <Button asChild><a href="/historico">Ver histórico <ArrowRight /></a></Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SolverLoading() {
  return <div className="solver-loading" role="status" aria-live="polite">Carregando questões…<div aria-hidden="true"><span /><span /><span /></div></div>;
}

function SolverMetadata({ question, index }: { question: Question; index?: number }) {
  const exam = [question.board, question.organization, question.contest, question.role, question.year, question.originalNumber ? `Questão ${question.originalNumber}` : null].filter(Boolean).join(" · ");
  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    {index !== undefined ? <span className="solver-source">Questão {index + 1}</span> : null}
    <span className="solver-source">{question.sourceType}</span>
    <strong className="solver-taxonomy">{question.disciplineName}</strong>
    {question.topicName ? <span className="solver-taxonomy">{question.topicName}</span> : null}
    {question.subtopic ? <span className="solver-taxonomy">{question.subtopic}</span> : null}
    {exam ? <span className="solver-exam">{exam}</span> : null}
  </div>;
}

function NoChoice({ query }: { query: string }) {
  return <p className="text-sm text-muted-foreground" role="status">Nenhum resultado para “{query.trim()}”. A busca ignora acentos e maiúsculas.</p>;
}
