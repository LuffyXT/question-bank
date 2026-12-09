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
import { PageHeading } from "@/components/shell/page-heading";
import { MediaGallery } from "@/components/shared/media-gallery";
import { CatalogMultiFilter } from "@/components/shared/catalog-multi-filter";
import { addMultiFilter, childrenForDiscipline, childrenForTopic, keepValidIds } from "@/lib/catalog-selection";
import { QuestionDeleteDialog } from "@/components/shared/question-delete-dialog";
import { difficultyLabel, enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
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
import { StudyText } from "@/components/shared/study-text";

export function QuestionBank() {
  const { t } = useI18n();
  const B = t.bank;
  const C = t.catalog;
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
  const [roleIds,setRoleIds]=useState<number[]>([]);
  const [difficultyIds,setDifficultyIds]=useState<number[]>([]);
  const [years,setYears]=useState<number[]>([]);
  const [status, setStatus] = useState("all");
  const [commentFilter, setCommentFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);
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
      addMultiFilter(params,"roleIds",roleIds);
      addMultiFilter(params,"difficultyIds",difficultyIds);
      addMultiFilter(params,"years",years);
      if (status !== "all") params.set("status", status);
      if (commentFilter !== "all") params.set("comment", commentFilter);
      const questionResponse=await fetch(`/api/questions?${params}`, { cache: "no-store",signal:controller.signal });
      const questionPayload = await questionResponse.json() as { questions: Question[]; total?: number; error?: string };
      if (!questionResponse.ok) throw new Error(questionPayload.error);
      if (version !== loadVersion.current) return;
      const lastPage = Math.max(1, Math.ceil(Number(questionPayload.total || 0) / 25));
      if (page > lastPage) { setPage(lastPage); return; }
      setQuestions(questionPayload.questions);
      setTotal(Number(questionPayload.total || 0));
    } catch (reason) {
      if (version === loadVersion.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : B.loadFailed);
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [search, disciplineIds, topicIds, subtopicIds, boardIds, organizationIds, contestIds, roleIds, difficultyIds, years, status, commentFilter, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(()=>()=>{activeRequest.current?.abort();},[]);

  useEffect(()=>{
    let active=true;
    // When the catalog changes (bank-meta-changed), drop filters on deleted or deactivated entries:
    // the API rejects inactive filters. The array only changes (and reloads) if some ID was removed.
    const prune=(ids:number[],items:Array<{id:number}>)=>{const kept=keepValidIds(ids,items);return kept.length===ids.length?ids:kept;};
    const refresh=()=>{getMeta().then((meta)=>{if(active){setDisciplines(meta.disciplines);setTopics(meta.topics??[]);setSubtopics(meta.subtopics??[]);setCatalog(meta);
      setBoardIds((ids)=>prune(ids,meta.boards??[]));setOrganizationIds((ids)=>prune(ids,meta.organizations??[]));setContestIds((ids)=>prune(ids,meta.contests??[]));
      setRoleIds((ids)=>prune(ids,meta.roles??[]));setDifficultyIds((ids)=>prune(ids,meta.difficulties??[]));}}).catch((error)=>{if(active)setError(error.message);});};
    refresh();window.addEventListener("bank-meta-changed",refresh);
    return ()=>{active=false;window.removeEventListener("bank-meta-changed",refresh);};
  },[]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    if (search === searchInput.trim() && page === 1) void load();
    else { setSearch(searchInput.trim()); setPage(1); }
  }

  function clearFilters() {
    setSearch(""); setSearchInput(""); setDisciplineIds([]);setTopicIds([]);setSubtopicIds([]);setBoardIds([]);setOrganizationIds([]);setContestIds([]);setRoleIds([]);setDifficultyIds([]);setYears([]);setStatus("all"); setCommentFilter("all"); setPage(1);
  }

  function filtersChanged(){setPage(1);}

  async function applyBulk(choice=bulkAction){
    if(mutating||!choice||!selectedIds.length)return;
    if(choice==="delete"&&!window.confirm(B.confirmDelete(selectedIds.length)))return;
    if(choice==="status:Anulada"&&!window.confirm(B.confirmAnnul(selectedIds.length)))return;
    const [action,value]=choice.includes(":")?choice.split(":",2):[choice,undefined];
    setMutating(true);
    try{
      let affected=0,recalculated=0;
      const failed:Array<{id:number;reason?:string}>=[];
      for(let index=0;index<selectedIds.length;index+=500){
        const batch=selectedIds.slice(index,index+500);
        const response=await fetch("/api/questions/bulk",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({ids:batch,action,value})});
        const payload=await response.json() as {error?:string;affected?:number;recalculatedAttempts?:number;results?:Array<{id:number;ok:boolean;reason?:string}>};
        if(!response.ok){failed.push(...selectedIds.slice(index).map((id)=>({id,reason:payload.error||B.actionFailed})));break;}
        affected+=payload.affected??0;recalculated+=payload.recalculatedAttempts??0;
        failed.push(...(payload.results?.filter((item)=>!item.ok)??[]));
      }
      toast.info(B.bulkResult(affected,action==="delete",recalculated,failed.length));
      setBulkFailures(failed);setSelectedIds(failed.map((item)=>item.id));setBulkAction("");
      if(action==="delete"&&affected)window.dispatchEvent(new Event("bank-meta-changed"));
      await load();
    }catch(reason){toast.error(reason instanceof Error?reason.message:B.actionFailed);}
    finally{setMutating(false);}
  }

  async function showDetail(id: number) {
    try {
      const response = await fetch(`/api/questions/${id}`, { cache: "no-store" });
      const payload = await response.json() as { question: Question; error?: string };
      if (!response.ok) throw new Error(payload.error);
      setDetail(payload.question);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : B.openFailed);
    }
  }

  // Close the detail (if open) and open the delete dialog, which asks the server for the impact.
  function inspectDeletion(id:number){ setDetail(null); setDeleteId(id); }
  async function questionDeleted(){
    setDeleteId(null);
    window.dispatchEvent(new Event("bank-meta-changed"));await load();
  }

  async function duplicateQuestion(id: number) {
    try {
      const sourceResponse = await fetch(`/api/questions/${id}`, { cache: "no-store" });
      const sourcePayload = await sourceResponse.json() as { question: Question; error?: string };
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
          sourceName: question.sourceName ? B.copySuffix(question.sourceName) : B.manualCopy,
        }),
      });
      const payload = await response.json() as { question?: Question; error?: string };
      if (!response.ok) throw new Error(payload.error);
      const copiedId = Number(payload.question?.id);
      if (question.images?.length && copiedId) {
        try {
          for (const image of question.images) {
            const original = await fetch(`/api/media/${image.id}`, { cache: "no-store" });
            if (!original.ok) throw new Error(B.readImageFailed);
            const data = new FormData();
            data.set("owner", "question");
            data.set("id", String(copiedId));
            data.set("altText", image.altText);
            data.set("file", new File([await original.blob()], image.originalName, { type: image.mimeType }));
            const uploaded = await fetch("/api/media", { method: "POST", body: data });
            if (!uploaded.ok) throw new Error(B.copyImagesFailed);
          }
        } catch {
          toast.error(B.partialCopy);
          await load();
          return;
        }
      }
      toast.success(B.copied);
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : B.duplicateFailed);
    }
  }

  return (
    <div data-question-bank="">
      <PageHeading
        title={B.title}
        description={B.description}
        actions={
          <Button asChild>
            <a href="/questions/new"><Plus /> {B.newQuestion}</a>
          </Button>
        }
      />

      <section className="bank-search" aria-label={B.searchArea}>
          <form onSubmit={submitSearch} className="bank-search-form">
            <div className="bank-search-field relative min-w-0">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label={B.searchLabel}
                className="pl-9"
                placeholder={B.searchPlaceholder}
                title={B.searchTitle}
                onKeyDown={(event)=>{if(event.key==="Escape"&&searchInput){event.preventDefault();setSearchInput("");setSearch("");setPage(1);}}}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>
            <Select value={status} onValueChange={(value)=>{setStatus(value);setPage(1);}}>
              <SelectTrigger className="w-full" aria-label={B.statusFilter}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{B.allStatuses}</SelectItem>
                {['Ativa', 'Anulada', 'Desatualizada', 'Sem gabarito', 'Em revisão'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "questionStatus", item)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={commentFilter} onValueChange={(value)=>{setCommentFilter(value);setPage(1);}}>
              <SelectTrigger className="w-full" aria-label={B.commentFilter}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{B.allComments}</SelectItem>
                <SelectItem value="with">{B.withComment}</SelectItem>
                <SelectItem value="without">{B.withoutComment}</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" variant="secondary"><Search /> {B.search}</Button>
          </form>
          {searchInput.trim() !== search ? <p className="bank-search-draft">{B.draft}</p> : null}
          <details className="bank-filters"><summary>{B.filters}</summary>
          {!catalog && !error ? <p role="status" className="bank-notice">{B.catalogUnavailable}</p> : null}
          <div className="bank-filter-grid">
            <CatalogMultiFilter label={C.subjects} items={disciplines} selected={disciplineIds} onChange={(ids)=>{setDisciplineIds(ids);const validTopics=childrenForDiscipline(topics,ids);const kept=keepValidIds(topicIds,validTopics);setTopicIds(kept);setSubtopicIds(keepValidIds(subtopicIds,childrenForTopic(subtopics,kept)));filtersChanged();}}/>
            <CatalogMultiFilter label={C.topics} items={childrenForDiscipline(topics,disciplineIds)} selected={topicIds} onChange={(ids)=>{setTopicIds(ids);setSubtopicIds(keepValidIds(subtopicIds,childrenForTopic(subtopics,ids)));filtersChanged();}}/>
            <CatalogMultiFilter label={C.subtopics} items={childrenForTopic(subtopics,topicIds)} selected={subtopicIds} onChange={(ids)=>{setSubtopicIds(ids);filtersChanged();}} empty={t.filters.selectTopicFirst}/>
            <CatalogMultiFilter label={C.boards} items={catalog?.boards||[]} selected={boardIds} onChange={(ids)=>{setBoardIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label={C.organizations} items={catalog?.organizations||[]} selected={organizationIds} onChange={(ids)=>{setOrganizationIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label={C.contests} items={catalog?.contests||[]} selected={contestIds} onChange={(ids)=>{setContestIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label={C.roles} items={catalog?.roles||[]} selected={roleIds} onChange={(ids)=>{setRoleIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label={C.difficulties} items={catalog?.difficulties||[]} selected={difficultyIds} onChange={(ids)=>{setDifficultyIds(ids);filtersChanged();}}/>
            <CatalogMultiFilter label={C.years} items={(catalog?.years||[]).map((year)=>({id:year,name:String(year)}))} selected={years} onChange={(ids)=>{setYears(ids);filtersChanged();}} empty={t.filters.noYears}/>
          </div>
          </details>
          {(search || disciplineIds.length || topicIds.length || subtopicIds.length || boardIds.length || organizationIds.length || contestIds.length || roleIds.length || difficultyIds.length || years.length || status !== "all" || commentFilter !== "all") ? <div className="bank-applied-filters"><span className="bank-filter-caption">{B.applied}</span>{search ? <span className="bank-filter-value">{B.sentText(search)}</span> : null}{[disciplineIds,topicIds,subtopicIds,boardIds,organizationIds,contestIds,roleIds,difficultyIds,years].map((ids,index)=>ids.length?<span key={index} className="bank-filter-value">{[C.subjects,C.topics,C.subtopics,C.boards,C.organizations,C.contests,C.roles,C.difficulties,C.years][index]}: {ids.length}</span>:null)}{status!=="all" ? <span className="bank-filter-value">{B.statusValue(enumLabel(t, "questionStatus", status))}</span> : null}{commentFilter!=="all" ? <span className="bank-filter-value">{commentFilter==="with"?B.withComment:B.withoutComment}</span> : null}<Button type="button" variant="ghost" size="sm" onClick={clearFilters}>{B.clearFilters}</Button></div> : null}
      </section>
      <div className="bank-list-heading"><p className="text-sm text-muted-foreground" aria-live="polite">{error ? B.countUnavailable : loading ? B.searching : B.found(total)}</p>{questions.length ? <label className="bank-page-select"><Checkbox aria-label={B.selectPageMobile} checked={questions.every((q)=>selectedIds.includes(q.id))} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,...questions.map((q)=>q.id)])]:current.filter((id)=>!questions.some((q)=>q.id===id)))}/>{B.selectThisPage}</label> : null}</div>
      {bulkFailures.length?<section role="status" className="bank-bulk-failures"><strong>{B.kept(bulkFailures.length)}</strong><ul className="mt-2 list-inside list-disc">{bulkFailures.map((item)=><li key={item.id}>#{item.id}: {item.reason}</li>)}</ul></section>:null}

      {selectedIds.length ? <section className="bank-bulk" aria-label={B.selectionLabel}><strong>{B.selectedAcross(selectedIds.length)}</strong><Select value={bulkAction} onValueChange={setBulkAction}><SelectTrigger className="bank-bulk-choice" aria-label={B.bulkAction}><SelectValue placeholder={B.bulkAction}/></SelectTrigger><SelectContent><SelectItem value="mark-review">{B.markReview}</SelectItem><SelectItem value="unmark-review">{B.unmarkReview}</SelectItem>{(["Ativa","Em revisão","Desatualizada","Anulada"] as const).map((item)=><SelectItem key={item} value={`status:${item}`}>{B.statusOption(enumLabel(t, "questionStatus", item))}</SelectItem>)}{disciplines.map((entry)=><SelectItem key={`discipline-${entry.id}`} value={`discipline:${entry.id}`}>{B.subjectOption(entry.name)}</SelectItem>)}{topics.map((entry)=><SelectItem key={`topic-${entry.id}`} value={`topic:${entry.id}`}>{B.topicOption(entry.name)}</SelectItem>)}{subtopics.map((entry)=><SelectItem key={`subtopic-${entry.id}`} value={`subtopic:${entry.id}`}>{B.subtopicOption(entry.name)}</SelectItem>)}</SelectContent></Select><Button onClick={()=>void applyBulk()} disabled={mutating || !bulkAction}>{B.applySelected}</Button><Button variant="outline" onClick={()=>void applyBulk("delete")} disabled={mutating}><Trash2/> {B.deleteSelected}</Button><Button variant="ghost" onClick={()=>setSelectedIds([])}>{B.clearSelection}</Button>{mutating ? <span role="status" className="bank-notice">{B.processing}</span> : null}<p className="bank-selection-note">{B.selectionNote}</p></section>:null}

      {loading && !questions.length ? (
        <p role="status" className="bank-loading">{B.loading}</p>
      ) : error ? (
        <div role="alert" className="bank-error">{error}</div>
      ) : questions.length ? (
        <div className="bank-list">
          <div className="overflow-x-auto">
            <Table className="responsive-table [--table-min-width:54rem] bank-table" role="table">
              <TableHeader>
                <TableRow>
                  <TableHead className="bank-selection-column"><label className="bank-checkbox-target"><span className="sr-only">{B.selectCurrentPage}</span><Checkbox aria-label={B.selectPage} checked={questions.length>0&&questions.every((q)=>selectedIds.includes(q.id))} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,...questions.map((q)=>q.id)])]:current.filter((id)=>!questions.some((q)=>q.id===id)))}/></label></TableHead>
                  <TableHead className="w-16 min-w-16">ID</TableHead>
                  <TableHead className="w-[40%] min-w-[320px]">{B.colQuestion}</TableHead>
                  <TableHead className="min-w-36">{B.colSubject}</TableHead>
                  <TableHead className="min-w-24">{B.colSource}</TableHead>
                  <TableHead className="min-w-24">{B.colStatus}</TableHead>
                  <TableHead className="min-w-24 text-center">{B.colAttempts}</TableHead>
                  <TableHead className="w-48 min-w-48 text-right">{B.colActions}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {questions.map((question) => (
                  <TableRow key={question.id} data-selected={selectedIds.includes(question.id)}>
                    <TableCell data-label={B.colSelect}><label className="bank-checkbox-target"><span className="sr-only">{B.selectQuestion(question.id)}</span><Checkbox aria-label={B.selectQuestion(question.id)} checked={selectedIds.includes(question.id)} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,question.id])]:current.filter((id)=>id!==question.id))}/></label></TableCell>
                    <TableCell data-col="id" data-label="ID" className="font-mono text-xs text-muted-foreground">#{question.id}</TableCell>
                    <TableCell data-col="question" data-label={B.colQuestion}>
                      <button type="button" className="bank-question-link control-focus" onClick={() => showDetail(question.id)}>
                        <span className="bank-question-excerpt">{question.statement}</span>
                        <span className="bank-question-context">
                          {topicLabel(t, question.topicName) || C.unknownTopic}
                          {question.board ? ` · ${question.board}` : ""}
                          {question.year ? ` · ${question.year}` : ""}
                        </span>
                        {question.comment ? <span className="bank-comment-indicator">{B.commented}</span> : null}
                      </button>
                    </TableCell>
                    <TableCell data-col="subject" data-label={B.colSubject} className="text-sm">{question.disciplineName}</TableCell>
                    <TableCell data-col="source" data-label={B.colSource}><OriginBadge source={question.sourceType} /></TableCell>
                    <TableCell data-col="status" data-label={B.colStatus}><span className="bank-status" data-status={question.status}>{enumLabel(t, "questionStatus", question.status)}</span></TableCell>
                    <TableCell data-col="attempts" data-label={B.colAttempts} className="text-center tabular-nums">{question.attemptCount ?? "—"}</TableCell>
                    <TableCell data-col="actions" data-label={B.colActions}>
                      <div className="bank-row-actions">
                        <Button variant="ghost" size="icon" aria-label={B.view(question.id)} onClick={() => showDetail(question.id)}><Eye /></Button>
                        <Button variant="ghost" size="icon" aria-label={B.edit(question.id)} asChild><a href={`/questions/${question.id}/edit`}><Pencil /></a></Button>
                        <Button variant="ghost" size="icon" aria-label={B.duplicate(question.id)} onClick={() => duplicateQuestion(question.id)}><Copy /></Button>
                        <Button variant="ghost" size="icon" aria-label={B.remove(question.id)} onClick={() => void inspectDeletion(question.id)}><Trash2 className="text-destructive" /></Button>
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
            <h2 className="mt-4 text-lg font-semibold">{B.empty}</h2>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              {B.emptyHint}
            </p>
            <div className="mt-5 flex gap-2">
              <Button variant="outline" onClick={clearFilters}><RotateCcw /> {B.clearFilters}</Button>
              <Button asChild><a href="/questions/new"><Plus /> {B.newQuestion}</a></Button>
            </div>
        </section>
      )}

      {!error && total>25 ? <div className="bank-pagination"><p className="text-sm text-muted-foreground">{B.pageInfo(page, Math.ceil(total/25), total)}</p><div className="flex gap-2"><Button variant="outline" disabled={page<=1} onClick={()=>setPage((value)=>Math.max(1,value-1))}>{B.previous}</Button><Button variant="outline" disabled={page>=Math.ceil(total/25)} onClick={()=>setPage((value)=>value+1)}>{B.next}</Button></div></div>:null}

      <QuestionDeleteDialog questionId={deleteId} onClose={()=>setDeleteId(null)} onDeleted={questionDeleted} />

      <Sheet open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent data-bank-detail="" className="bank-detail">
          {detail ? <QuestionDetail question={detail} onDelete={()=>inspectDeletion(detail.id)} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function OriginBadge({ source }: { source: string }) {
  const { t } = useI18n();
  return <span className="bank-origin">{enumLabel(t, "sourceType", source)}</span>;
}

function QuestionDetail({ question, onDelete }: { question: Question; onDelete: () => void }) {
  const { t } = useI18n();
  const B = t.bank;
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
      toast.success(manualReview ? B.reviewRemoved : B.reviewAdded);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : B.reviewFailed);
    }
  }

  return (
    <>
      <SheetHeader className="bank-detail-header">
        <div className="flex flex-wrap items-center gap-2">
          <OriginBadge source={question.sourceType} />
          <span className="bank-detail-meta">{B.difficulty(difficultyLabel(t, question.difficulty))}</span>
        </div>
        <SheetTitle className="pt-3">{B.questionTitle(question.id)}</SheetTitle>
        <SheetDescription>
          {question.disciplineName}{question.topicName ? ` · ${topicLabel(t, question.topicName)}` : ""}
        </SheetDescription>
      </SheetHeader>
      <div className="bank-detail-content">
        {question.baseTextContent ? (
          <section className="bank-detail-base">
            <h3 className="mb-2 text-sm font-semibold">{question.baseTextTitle || B.passage}</h3>
            <StudyText className="bank-detail-prose" text={question.baseTextContent} />
            <MediaGallery images={question.baseTextImages} label={B.passageImages} />
          </section>
        ) : null}
        <StudyText className="bank-detail-prose bank-detail-statement" text={question.statement} />
        <MediaGallery images={question.images} label={B.questionImages} />
        <div className="space-y-3">
          {question.options?.map((option) => (
            <div key={option.label} className="read-only-option bank-detail-option">
              <strong className="answer-marker text-primary">{option.label})</strong>
              <span className="bank-detail-prose">{option.content}</span>
            </div>
          ))}
        </div>
        <div className="bank-detail-answer">
          <strong>{B.answerKey}</strong> {question.answerKey || B.notIdentified}
        </div>
        {question.comment ? (
          <section>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{B.comment}</h3>
              <span className="bank-detail-meta">{B.commentSource(enumLabel(t, "commentOrigin", question.commentOrigin))}</span>
              <span className="bank-detail-meta">{B.commentReview(enumLabel(t, "commentReviewStatus", question.commentReviewStatus))}</span>
            </div>
            <StudyText className="bank-detail-prose" text={question.comment} />
          </section>
        ) : <p className="text-sm text-muted-foreground">{B.noComment}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={toggleManualReview}>
            {manualReview ? <BookmarkCheck /> : <Bookmark />}
            {manualReview ? B.markedForReview : B.markReview}
          </Button>
          <Button asChild><a href={`/questions/${question.id}/edit`}><Pencil /> {B.editQuestion}</a></Button>
          <Button variant="outline" className="bank-detail-delete sm:col-span-2" onClick={onDelete}><Trash2 /> {B.deleteQuestion}</Button>
        </div>
      </div>
    </>
  );
}
