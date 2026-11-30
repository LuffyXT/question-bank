"use client";

import "./question-bank.css";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Copy,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/page-heading";
import { MediaGallery } from "@/components/media-gallery";
import { CatalogMultiFilter } from "@/components/catalog-multi-filter";
import { addMultiFilter, childrenForDiscipline, childrenForTopic, keepValidIds } from "@/lib/catalog-selection";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Discipline, ManagedEntity, MetaCatalog, Question, Topic } from "@/lib/types";
import type { DeletionImpact } from "@/lib/server/deletion";

export function QuestionBank() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subtopics, setSubtopics] = useState<ManagedEntity[]>([]);
  const [catalog,setCatalog]=useState<MetaCatalog|null>(null);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const loadVersion = useRef(0);
  const activeRequest=useRef<AbortController|null>(null);
  const [mutating, setMutating] = useState(false);
  const [disciplineIds,setDisciplineIds]=useState<number[]>([]);
  const [topicIds,setTopicIds]=useState<number[]>([]);
  const [subtopicIds,setSubtopicIds]=useState<number[]>([]);
  const [boardIds,setBoardIds]=useState<number[]>([]);
  const [organizationIds,setOrganizationIds]=useState<number[]>([]);
  const [contestIds,setContestIds]=useState<number[]>([]);
  const [years,setYears]=useState<number[]>([]);
  const [status, setStatus] = useState("all");
  const [commentFilter, setCommentFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<DeletionImpact|null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteFinalStep, setDeleteFinalStep] = useState(false);
  const [detail, setDetail] = useState<Question | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [bulkAction, setBulkAction] = useState("");
  const [bulkFailures,setBulkFailures]=useState<Array<{id:number;reason?:string}>>([]);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    activeRequest.current?.abort();
    const controller=new AbortController();activeRequest.current=controller;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page:String(page), pageSize:"25" });
      if (search.trim()) params.set("q", search.trim());
      addMultiFilter(params,"disciplineIds",disciplineIds);
      addMultiFilter(params,"topicIds",topicIds);
      addMultiFilter(params,"subtopicIds",subtopicIds);
      addMultiFilter(params,"boardIds",boardIds);
      addMultiFilter(params,"organizationIds",organizationIds);
      addMultiFilter(params,"contestIds",contestIds);
      addMultiFilter(params,"years",years);
      if (status !== "all") params.set("status", status);
      if (commentFilter !== "all") params.set("comment", commentFilter);
      const questionResponse=await fetch(`/api/questions?${params}`, { cache: "no-store",signal:controller.signal });
      const questionPayload = await questionResponse.json();
      if (!questionResponse.ok) throw new Error(questionPayload.error);
      if (version !== loadVersion.current) return;
      const lastPage = Math.max(1, Math.ceil(Number(questionPayload.total || 0) / 25));
      if (page > lastPage) { setPage(lastPage); return; }
      setQuestions(questionPayload.questions);
      setTotal(Number(questionPayload.total || 0));
    } catch (reason) {
      if (version === loadVersion.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Não foi possível carregar.");
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [search, disciplineIds, topicIds, subtopicIds, boardIds, organizationIds, contestIds, years, status, commentFilter, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(()=>()=>{activeRequest.current?.abort();},[]);

  useEffect(()=>{
    let active=true;
    const refresh=()=>{getMeta().then((meta)=>{if(active){setDisciplines(meta.disciplines);setTopics(meta.topics??[]);setSubtopics(meta.subtopics??[]);setCatalog(meta);}}).catch((error)=>{if(active)setError(error.message);});};
    refresh();window.addEventListener("bank-meta-changed",refresh);
    return ()=>{active=false;window.removeEventListener("bank-meta-changed",refresh);};
  },[]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    if (search === searchInput.trim() && page === 1) void load();
    else { setSearch(searchInput.trim()); setPage(1); }
  }

  function clearFilters() {
    setSearch(""); setSearchInput(""); setDisciplineIds([]);setTopicIds([]);setSubtopicIds([]);setBoardIds([]);setOrganizationIds([]);setContestIds([]);setYears([]);setStatus("all"); setCommentFilter("all"); setPage(1);
  }

  function filtersChanged(){setPage(1);}

  async function applyBulk(choice=bulkAction){
    if(mutating||!choice||!selectedIds.length)return;
    if(choice==="delete"&&!window.confirm(`Excluir ${selectedIds.length} questões selecionadas? As que possuem histórico serão preservadas.`))return;
    const [action,value]=choice.includes(":")?choice.split(":",2):[choice,undefined];
    setMutating(true);
    try{
      let affected=0;
      const failed:Array<{id:number;reason?:string}>=[];
      for(let index=0;index<selectedIds.length;index+=500){
        const batch=selectedIds.slice(index,index+500);
        const response=await fetch("/api/questions/bulk",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({ids:batch,action,value})});
        const payload=await response.json() as {error?:string;affected?:number;results?:Array<{id:number;ok:boolean;reason?:string}>};
        if(!response.ok){failed.push(...selectedIds.slice(index).map((id)=>({id,reason:payload.error||"Ação não concluída."})));break;}
        affected+=payload.affected??0;
        failed.push(...(payload.results?.filter((item)=>!item.ok)??[]));
      }
      toast.info(`${affected} questão(ões) ${action==="delete"?"excluída(s)":"atualizada(s)"}.${failed.length?` ${failed.length} bloqueada(s).`:""}`);
      setBulkFailures(failed);setSelectedIds(failed.map((item)=>item.id));setBulkAction("");
      if(action==="delete"&&affected)window.dispatchEvent(new Event("bank-meta-changed"));
      await load();
    }catch(reason){toast.error(reason instanceof Error?reason.message:"Ação não concluída.");}
    finally{setMutating(false);}
  }

  async function showDetail(id: number) {
    try {
      const response = await fetch(`/api/questions/${id}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setDetail(payload.question);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível abrir a questão.");
    }
  }

  async function inspectDeletion(id:number){
    setDeleteId(id);setDeleteImpact(null);setDeleteFinalStep(false);setDeleteBusy(true);
    try{const response=await fetch(`/api/questions/${id}?impact=1`,{cache:"no-store"});const payload=await response.json();if(!response.ok)throw new Error(payload.error);setDeleteImpact(payload.impact);}
    catch(reason){toast.error(reason instanceof Error?reason.message:"Não foi possível consultar os relacionamentos.");setDeleteId(null);}
    finally{setDeleteBusy(false);}
  }
  async function removeQuestion() {
    if (!deleteId) return;
    setDeleteBusy(true);
    try {
      const response = await fetch(`/api/questions/${deleteId}${deleteImpact?.requiresPermanent?"?permanent=1":""}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      toast.success("Questão excluída.");
      setDeleteId(null);
      setDeleteImpact(null);
      window.dispatchEvent(new Event("bank-meta-changed"));await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível excluir.");
    }finally{setDeleteBusy(false);}
  }

  async function duplicateQuestion(id: number) {
    try {
      const sourceResponse = await fetch(`/api/questions/${id}`, { cache: "no-store" });
      const sourcePayload = await sourceResponse.json();
      if (!sourceResponse.ok) throw new Error(sourcePayload.error);
      const question: Question = sourcePayload.question;
      const response = await fetch("/api/questions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...question,
          topicName: question.topicName,
          baseTextTitle: question.baseTextTitle,
          baseTextContent: question.baseTextContent,
          sourceName: question.sourceName ? `${question.sourceName} · cópia` : "Cópia manual",
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      const copiedId = Number(payload.question?.id);
      if (question.images?.length && copiedId) {
        try {
          for (const image of question.images) {
            const original = await fetch(`/api/media/${image.id}`, { cache: "no-store" });
            if (!original.ok) throw new Error("Não foi possível ler a imagem original.");
            const data = new FormData();
            data.set("owner", "question");
            data.set("id", String(copiedId));
            data.set("altText", image.altText);
            data.set("file", new File([await original.blob()], image.originalName, { type: image.mimeType }));
            const uploaded = await fetch("/api/media", { method: "POST", body: data });
            if (!uploaded.ok) throw new Error("Não foi possível copiar todas as imagens.");
          }
        } catch {
          toast.error("A questão foi duplicada, mas nem todas as imagens foram copiadas. Confira a nova questão.");
          await load();
          return;
        }
      }
      toast.success("Cópia criada para edição.");
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível duplicar.");
    }
  }

  return (
    <div data-question-bank="">
      <PageHeading
        title="Banco de questões"
        description="Localize questões, confira os registros e administre o acervo."
        actions={
          <Button asChild>
            <a href="/nova"><Plus /> Nova questão</a>
          </Button>
        }
      />

      <section className="bank-search" aria-label="Pesquisa e filtros">
          <form onSubmit={submitSearch} className="bank-search-form">
            <div className="bank-search-field relative min-w-0">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Pesquisar questões"
                className="pl-9"
                placeholder="Enunciado, comentário, banca, cargo ou assunto"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>
            <Select value={status} onValueChange={(value)=>{setStatus(value);setPage(1);}}>
              <SelectTrigger className="w-full" aria-label="Filtrar por status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                {['Ativa', 'Anulada', 'Desatualizada', 'Sem gabarito', 'Em revisão'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={commentFilter} onValueChange={(value)=>{setCommentFilter(value);setPage(1);}}>
              <SelectTrigger className="w-full" aria-label="Filtrar por comentário"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os comentários</SelectItem>
                <SelectItem value="with">Com comentário</SelectItem>
                <SelectItem value="without">Sem comentário</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" variant="secondary"><Search /> Buscar</Button>
          </form>
          {searchInput.trim() !== search ? <p className="bank-search-draft">Texto digitado ainda não enviado. Use Buscar para pesquisar esse texto.</p> : null}
          <details className="bank-filters"><summary>Filtros de classificação e origem</summary>
          {!catalog && !error ? <p role="status" className="bank-notice">Catálogo ainda não disponível.</p> : null}
          <div className="bank-filter-grid">
            <CatalogMultiFilter label="Disciplinas" items={disciplines} selected={disciplineIds} onChange={(ids)=>{setDisciplineIds(ids);const validTopics=childrenForDiscipline(topics,ids);const kept=keepValidIds(topicIds,validTopics);setTopicIds(kept);setSubtopicIds(keepValidIds(subtopicIds,childrenForTopic(subtopics,kept)));filtersChanged();}}/>
            <CatalogMultiFilter label="Assuntos" items={childrenForDiscipline(topics,disciplineIds)} selected={topicIds} onChange={(ids)=>{setTopicIds(ids);setSubtopicIds(keepValidIds(subtopicIds,childrenForTopic(subtopics,ids)));filtersChanged();}}/>
            <CatalogMultiFilter label="Subassuntos" items={childrenForTopic(subtopics,topicIds)} selected={subtopicIds} onChange={(ids)=>{setSubtopicIds(ids);filtersChanged();}} empty="Selecione primeiro um assunto."/>
            <CatalogMultiFilter label="Bancas" items={catalog?.boards||[]} selected={boardIds} onChange={(ids)=>{setBoardIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label="Órgãos" items={catalog?.organizations||[]} selected={organizationIds} onChange={(ids)=>{setOrganizationIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label="Concursos" items={catalog?.contests||[]} selected={contestIds} onChange={(ids)=>{setContestIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label="Anos" items={(catalog?.years||[]).map((year)=>({id:year,name:String(year)}))} selected={years} onChange={(ids)=>{setYears(ids);filtersChanged();}}/>
          </div>
          </details>
          {(search || disciplineIds.length || topicIds.length || subtopicIds.length || boardIds.length || organizationIds.length || contestIds.length || years.length || status !== "all" || commentFilter !== "all") ? <div className="bank-applied-filters"><span className="bank-filter-caption">Critérios selecionados</span>{search ? <span className="bank-filter-value">Texto enviado: {search}</span> : null}{[disciplineIds,topicIds,subtopicIds,boardIds,organizationIds,contestIds,years].map((ids,index)=>ids.length?<span key={index} className="bank-filter-value">{["Disciplinas","Assuntos","Subassuntos","Bancas","Órgãos","Concursos","Anos"][index]}: {ids.length}</span>:null)}{status!=="all" ? <span className="bank-filter-value">Status: {status}</span> : null}{commentFilter!=="all" ? <span className="bank-filter-value">{commentFilter==="with"?"Com comentário":"Sem comentário"}</span> : null}<Button type="button" variant="ghost" size="sm" onClick={clearFilters}>Limpar filtros</Button></div> : null}
      </section>
      <div className="bank-list-heading"><p className="text-sm text-muted-foreground" aria-live="polite">{error ? "Contagem indisponível" : loading ? "Buscando questões…" : `${total} questão(ões) encontrada(s)`}</p>{questions.length ? <label className="bank-page-select"><Checkbox aria-label="Selecionar página no celular" checked={questions.every((q)=>selectedIds.includes(q.id))} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,...questions.map((q)=>q.id)])]:current.filter((id)=>!questions.some((q)=>q.id===id)))}/>Selecionar esta página</label> : null}</div>
      {bulkFailures.length?<section role="status" className="bank-bulk-failures"><strong>{bulkFailures.length} questão(ões) preservada(s)</strong><ul className="mt-2 list-inside list-disc">{bulkFailures.map((item)=><li key={item.id}>#{item.id}: {item.reason}</li>)}</ul></section>:null}

      {selectedIds.length ? <section className="bank-bulk" aria-label="Ações das questões selecionadas"><strong>{selectedIds.length} selecionada(s) entre páginas</strong><Select value={bulkAction} onValueChange={setBulkAction}><SelectTrigger className="bank-bulk-choice" aria-label="Ação em lote"><SelectValue placeholder="Ação em lote"/></SelectTrigger><SelectContent><SelectItem value="mark-review">Marcar para revisão</SelectItem><SelectItem value="unmark-review">Desmarcar revisão</SelectItem><SelectItem value="status:Ativa">Status: Ativa</SelectItem><SelectItem value="status:Em revisão">Status: Em revisão</SelectItem><SelectItem value="status:Desatualizada">Status: Desatualizada</SelectItem>{disciplines.map((entry)=><SelectItem key={`discipline-${entry.id}`} value={`discipline:${entry.id}`}>Disciplina: {entry.name}</SelectItem>)}{topics.map((entry)=><SelectItem key={`topic-${entry.id}`} value={`topic:${entry.id}`}>Assunto: {entry.name}</SelectItem>)}{subtopics.map((entry)=><SelectItem key={`subtopic-${entry.id}`} value={`subtopic:${entry.id}`}>Subassunto: {entry.name}</SelectItem>)}</SelectContent></Select><Button onClick={()=>void applyBulk()} disabled={mutating || !bulkAction}>Aplicar somente às selecionadas</Button><Button variant="outline" onClick={()=>void applyBulk("delete")} disabled={mutating}><Trash2/> Excluir selecionadas</Button><Button variant="ghost" onClick={()=>setSelectedIds([])}>Limpar seleção</Button>{mutating ? <span role="status" className="bank-notice">Processando seleção…</span> : null}<p className="bank-selection-note">Selecionar uma página adiciona somente os registros exibidos. A seleção é mantida entre páginas e ao alterar filtros.</p></section>:null}

      {loading && !questions.length ? (
        <p role="status" className="bank-loading">Carregando questões…</p>
      ) : error ? (
        <div role="alert" className="bank-error">{error}</div>
      ) : questions.length ? (
        <div className="bank-list">
          <div className="overflow-x-auto">
            <Table className="responsive-table [--table-min-width:54rem] bank-table" role="table">
              <TableHeader>
                <TableRow>
                  <TableHead className="bank-selection-column"><label className="bank-checkbox-target"><span className="sr-only">Selecionar página atual</span><Checkbox aria-label="Selecionar página" checked={questions.length>0&&questions.every((q)=>selectedIds.includes(q.id))} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,...questions.map((q)=>q.id)])]:current.filter((id)=>!questions.some((q)=>q.id===id)))}/></label></TableHead>
                  <TableHead className="w-16 min-w-16">ID</TableHead>
                  <TableHead className="w-[40%] min-w-[320px]">Questão</TableHead>
                  <TableHead className="min-w-36">Disciplina</TableHead>
                  <TableHead className="min-w-24">Origem</TableHead>
                  <TableHead className="min-w-24">Status</TableHead>
                  <TableHead className="min-w-24 text-center">Tentativas</TableHead>
                  <TableHead className="w-48 min-w-48 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {questions.map((question) => (
                  <TableRow key={question.id} data-selected={selectedIds.includes(question.id)}>
                    <TableCell data-label="Selecionar"><label className="bank-checkbox-target"><span className="sr-only">Selecionar questão {question.id}</span><Checkbox aria-label={`Selecionar questão ${question.id}`} checked={selectedIds.includes(question.id)} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,question.id])]:current.filter((id)=>id!==question.id))}/></label></TableCell>
                    <TableCell data-label="ID" className="font-mono text-xs text-muted-foreground">#{question.id}</TableCell>
                    <TableCell data-label="Questão">
                      <button type="button" className="bank-question-link control-focus" onClick={() => showDetail(question.id)}>
                        <span className="bank-question-excerpt">{question.statement}</span>
                        <span className="bank-question-context">
                          {question.topicName || "Assunto não informado"}
                          {question.board ? ` · ${question.board}` : ""}
                          {question.year ? ` · ${question.year}` : ""}
                        </span>
                        {question.comment ? <span className="bank-comment-indicator">Comentada</span> : null}
                      </button>
                    </TableCell>
                    <TableCell data-label="Disciplina" className="text-sm">{question.disciplineName}</TableCell>
                    <TableCell data-label="Origem"><OriginBadge source={question.sourceType} /></TableCell>
                    <TableCell data-label="Status"><span className="bank-status" data-status={question.status}>{question.status}</span></TableCell>
                    <TableCell data-label="Tentativas" className="text-center tabular-nums">{question.attemptCount ?? "—"}</TableCell>
                    <TableCell data-label="Ações">
                      <div className="bank-row-actions">
                        <Button variant="ghost" size="icon" aria-label={`Visualizar questão ${question.id}`} onClick={() => showDetail(question.id)}><Eye /></Button>
                        <Button variant="ghost" size="icon" aria-label={`Editar questão ${question.id}`} asChild><a href={`/questoes/${question.id}/editar`}><Pencil /></a></Button>
                        <Button variant="ghost" size="icon" aria-label={`Duplicar questão ${question.id}`} onClick={() => duplicateQuestion(question.id)}><Copy /></Button>
                        <Button variant="ghost" size="icon" aria-label={`Excluir questão ${question.id}`} onClick={() => void inspectDeletion(question.id)}><Trash2 className="text-destructive" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : (
        <section className="bank-empty">
            <h2 className="mt-4 text-lg font-semibold">Nenhuma questão encontrada</h2>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Tente outro termo, limpe os filtros ou adicione uma questão ao seu acervo.
            </p>
            <div className="mt-5 flex gap-2">
              <Button variant="outline" onClick={clearFilters}><RotateCcw /> Limpar filtros</Button>
              <Button asChild><a href="/nova"><Plus /> Nova questão</a></Button>
            </div>
        </section>
      )}

      {!error && total>25 ? <div className="bank-pagination"><p className="text-sm text-muted-foreground">Página {page} de {Math.ceil(total/25)} · {total} questões</p><div className="flex gap-2"><Button variant="outline" disabled={page<=1} onClick={()=>setPage((value)=>Math.max(1,value-1))}>Anterior</Button><Button variant="outline" disabled={page>=Math.ceil(total/25)} onClick={()=>setPage((value)=>value+1)}>Próxima</Button></div></div>:null}

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => {if(!open&&!deleteBusy){setDeleteId(null);setDeleteImpact(null);}}}>
        <AlertDialogContent data-bank-deletion="">
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteFinalStep?`Confirmar exclusão permanente da questão #${deleteId}?`:`Excluir questão #${deleteId}?`}</AlertDialogTitle>
            <AlertDialogDescription>{deleteFinalStep?"Esta ação removerá permanentemente os registros relacionados e não poderá ser desfeita.":deleteBusy&&!deleteImpact?"Consultando relacionamentos...":deleteImpact?.dependencies.length?"Confira os relacionamentos encontrados antes de decidir.":"Nenhum relacionamento histórico encontrado."}</AlertDialogDescription>
          </AlertDialogHeader>
          {!deleteFinalStep&&deleteImpact?.dependencies.length?<ul className="max-h-56 space-y-2 overflow-y-auto text-sm">{deleteImpact.dependencies.map((entry)=><li key={entry.label} className="rounded-lg border p-2"><strong>{entry.count} {entry.label.toLowerCase()}</strong><span className="block text-muted-foreground">{entry.consequence}</span></li>)}</ul>:null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={deleteBusy||!deleteImpact} onClick={(event)=>{event.preventDefault();if(deleteImpact?.requiresPermanent&&!deleteFinalStep)setDeleteFinalStep(true);else void removeQuestion();}} className="bg-[var(--error)] text-[var(--error-bg)] hover:bg-[var(--error)]/90">{deleteImpact?.requiresPermanent&&!deleteFinalStep?"Continuar":"Excluir permanentemente"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent data-bank-detail="" className="bank-detail">
          {detail ? <QuestionDetail question={detail} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function OriginBadge({ source }: { source: string }) {
  return <span className="bank-origin">{source}</span>;
}

function QuestionDetail({ question }: { question: Question }) {
  const [manualReview, setManualReview] = useState(Boolean(question.manualReview));

  async function toggleManualReview() {
    try {
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ questionId: question.id, marked: !manualReview }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error);
      setManualReview((value) => !value);
      toast.success(manualReview ? "Marcação manual removida." : "Questão marcada para revisão.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível alterar a marcação.");
    }
  }

  return (
    <>
      <SheetHeader className="bank-detail-header">
        <div className="flex flex-wrap items-center gap-2">
          <OriginBadge source={question.sourceType} />
          <span className="bank-detail-meta">Dificuldade: {question.difficulty}</span>
        </div>
        <SheetTitle className="pt-3">Questão #{question.id}</SheetTitle>
        <SheetDescription>
          {question.disciplineName}{question.topicName ? ` · ${question.topicName}` : ""}
        </SheetDescription>
      </SheetHeader>
      <div className="bank-detail-content">
        {question.baseTextContent ? (
          <section className="bank-detail-base">
            <h3 className="mb-2 text-sm font-semibold">{question.baseTextTitle || "Texto-base"}</h3>
            <p className="bank-detail-prose">{question.baseTextContent}</p>
            <MediaGallery images={question.baseTextImages} label="Imagens do texto-base" />
          </section>
        ) : null}
        <p className="bank-detail-prose bank-detail-statement">{question.statement}</p>
        <MediaGallery images={question.images} label="Imagens da questão" />
        <div className="space-y-3">
          {question.options?.map((option) => (
            <div key={option.label} className="read-only-option bank-detail-option">
              <strong className="answer-marker text-primary">{option.label})</strong>
              <span className="bank-detail-prose">{option.content}</span>
            </div>
          ))}
        </div>
        <div className="bank-detail-answer">
          <strong>Gabarito:</strong> {question.answerKey || "Não identificado"}
        </div>
        {question.comment ? (
          <section>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">Comentário</h3>
              <span className="bank-detail-meta">Origem: {question.commentOrigin}</span>
              <span className="bank-detail-meta">Revisão: {question.commentReviewStatus}</span>
            </div>
            <p className="bank-detail-prose">{question.comment}</p>
          </section>
        ) : <p className="text-sm text-muted-foreground">Comentário: não disponível.</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={toggleManualReview}>
            {manualReview ? <BookmarkCheck /> : <Bookmark />}
            {manualReview ? "Marcada para revisão" : "Marcar para revisão"}
          </Button>
          <Button asChild><a href={`/questoes/${question.id}/editar`}><Pencil /> Editar questão</a></Button>
        </div>
      </div>
    </>
  );
}
