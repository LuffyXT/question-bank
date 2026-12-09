"use client";

import "./question-importer.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { CLASSIFICATION_CONFIDENCES, CLOSED_CANDIDATE_STATES, isOneOf } from "@/lib/canonical-values";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  FileCheck2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { extractFile } from "@/lib/client-file-extract";
import { MediaEditor, uploadPendingImages } from "@/components/shared/media-editor";
import { MediaGallery } from "@/components/shared/media-gallery";
import { removeQuestionOption } from "@/lib/question-options";
import { parseQuestionYear } from "@/lib/year";
import { getMeta, invalidateMeta } from "@/lib/client-meta";
import { importSelectionState, preparableCandidateIds, reconcileImportSelection, preserveConferenceSelection, mergeCandidateDraft, mergeCandidateYearText } from "@/lib/import-selection";
import { groupBatchFailures, runImportBatches } from "@/lib/import-batch";
import type {
  Discipline,
  ImportBaseText,
  ImportCandidate,
  ImportDetail,
  ImportSummary,
} from "@/lib/types";
import { PageHeading } from "@/components/shell/page-heading";
import { localizeMessage } from "@/lib/i18n/server-messages";
import { difficultyLabel, enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_VALUE = "__empty__";

type ApiError = { error?: string };
type ImportsPayload = ApiError & { imports: ImportSummary[] };
type ImportPayload = ApiError & { import: ImportDetail | null; removed?: boolean };
type CreatedImportsPayload = ApiError & { imports: ImportDetail[] };
type MetaPayload = ApiError & { disciplines: Discipline[] };

async function readJson<T>(response: Response) {
  return (await response.json()) as T;
}

function statusClass(status: string) {
  if (status === "Importado") return "tone-success";
  if (status === "Pronto para importar") return "tone-info";
  if (status === "Falhou" || status === "Cancelada") return "import-status-error";
  return "tone-warning";
}

export function QuestionImporter() {
  const { t, locale, formatDateTime: formatDate } = useI18n();
  const I = t.importer;
  const [imports, setImports] = useState<ImportSummary[]>([]);
  const [selectedImport, setSelectedImport] = useState<ImportDetail | null>(null);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState("");
  const [answerKeyText, setAnswerKeyText] = useState("");
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const currentImport = useRef<ImportDetail | null>(null);
  const requestVersion = useRef(0);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<number[]>([]);
  const [preparationIds, setPreparationIds] = useState<number[]>([]);
  const [stage, setStage] = useState<"review"|"conference"|"conclusion">("review");
  const [conferenceVisited, setConferenceVisited] = useState(false);
  const [dirtyIds, setDirtyIds] = useState<number[]>([]);
  const drafts = useRef(new Map<number, () => Record<string, unknown>>());
  const [batchResults,setBatchResults]=useState<Array<{id:number;ok:boolean;reason?:string}>>([]);
  const [batchProgress,setBatchProgress]=useState("");
  const [completion, setCompletion] = useState<{added:number;pending:number;failed:boolean}|null>(null);

  async function loadImports(selectId?: number) {
    const response = await fetch("/api/imports", { cache: "no-store" });
    const payload = await readJson<ImportsPayload>(response);
    if (!response.ok) throw new Error(payload.error || I.loadFailed);
    setImports(payload.imports);
    if (selectId) await loadImport(selectId);
  }

  async function loadImport(id: number) {
    const version = ++requestVersion.current;
    const response = await fetch(`/api/imports/${id}`, { cache: "no-store" });
    const payload = await readJson<ImportPayload>(response);
    if (!response.ok) throw new Error(payload.error || I.openFailed);
    if (!payload.import) throw new Error(I.unavailable);
    if (version === requestVersion.current) acceptImport(payload.import);
    return payload.import;
  }

  function acceptImport(next: ImportDetail) {
    const previous = currentImport.current;
    let saved: { preparationIds?: number[]; selectedCandidateIds?: number[]; stage?: "review"|"conference"|"conclusion"; conferenceVisited?: boolean } | null = null;
    if (previous?.id !== next.id) {
      try { saved = JSON.parse(sessionStorage.getItem(`import-selection:${next.id}`) || "null"); } catch { /* An old, invalid saved selection is ignored. */ }
    }
    setSelectedCandidateIds((ids) => previous?.id === next.id
      ? conferenceVisited ? preserveConferenceSelection(next.candidates, ids) : reconcileImportSelection(previous.candidates, next.candidates, ids)
      : Array.isArray(saved?.selectedCandidateIds) ? preserveConferenceSelection(next.candidates, saved.selectedCandidateIds) : importSelectionState(next.candidates, []).applicableIds);
    setPreparationIds((ids)=>previous?.id===next.id
      ? preparableCandidateIds(next.candidates).filter((id)=>ids.includes(id) || !preparableCandidateIds(previous.candidates).includes(id))
      : Array.isArray(saved?.preparationIds) ? preparableCandidateIds(next.candidates).filter((id)=>saved.preparationIds?.includes(id)) : preparableCandidateIds(next.candidates));
    if (previous?.id !== next.id) {
      setStage(next.status === "Importado" ? "conclusion" : saved?.stage === "conference" || saved?.stage === "conclusion" ? saved.stage : "review");
      setConferenceVisited(Boolean(saved?.conferenceVisited)); setCompletion(null); setDirtyIds([]);
    }
    currentImport.current = next;
    setSelectedImport(next);
  }

  useEffect(() => {
    if (!selectedImport) return;
    sessionStorage.setItem(`import-selection:${selectedImport.id}`, JSON.stringify({stage,preparationIds,selectedCandidateIds,conferenceVisited}));
  }, [selectedImport, stage, preparationIds, selectedCandidateIds, conferenceVisited]);

  function openImport(id: number) {
    setError("");
    void loadImport(id).catch((reason) => setError(reason.message || I.openFailed));
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      getMeta() as Promise<MetaPayload>,
      fetch("/api/imports", { cache: "no-store" }).then((response) => readJson<ImportsPayload>(response)),
    ])
      .then(([meta, importPayload]) => {
        if (!active) return;
        if (meta.error || importPayload.error) throw new Error(meta.error || importPayload.error);
        setDisciplines(meta.disciplines);
        setImports(importPayload.imports);
      })
      .catch((reason) => setError(reason.message || I.prepareFailed))
      .finally(() => active && setLoading(false));
    const refreshMeta = () => {
      invalidateMeta();getMeta().then((payload) => {if (active) setDisciplines(payload.disciplines);}).catch((reason) => active && setError(reason.message));
    };
    window.addEventListener("bank-meta-changed", refreshMeta);
    return () => {
      window.removeEventListener("bank-meta-changed", refreshMeta);
      active = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, []);

  async function startImport(event: FormEvent) {
    event.preventDefault();
    if (!files.length && !pastedText.trim()) {
      setError(I.needInput);
      return;
    }
    setProcessing(true);
    setError("");
    try {
      const results = await Promise.allSettled(files.map(extractFile));
      const failed = results.find((result)=>result.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
      const items: Array<Record<string, unknown>> = results.map((result, index) =>
        result.status === "fulfilled"
          ? {name:result.value.name,type:result.value.type,size:result.value.size,hash:result.value.hash,text:result.value.text,notes:result.value.notes,hasVisual:result.value.hasVisual}
          : {
              name: files[index].name,
              type: files[index].type || "application/octet-stream",
              size: files[index].size,
              text: "",
              notes:
                result.reason instanceof Error
                  ? result.reason.message
                  : I.extractFailed,
            },
      );
      if (pastedText.trim()) items.push({ text: pastedText.trim(), type: "text/plain", size: pastedText.length });
      const response = await fetch("/api/imports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const payload = await readJson<CreatedImportsPayload>(response);
      if (!response.ok) throw new Error(payload.error || I.analyzeFailed);
      const imageWarnings:string[]=[];
      const imageUploads=new Map<string,Array<()=>Promise<void>>>();
      for(const [index,entry] of results.entries()){
        if(entry.status!=="fulfilled"||!entry.value.visuals?.length)continue;
        const prepared=payload.imports[index];
        if(!prepared)continue;
        for(const visual of entry.value.visuals){
          const target=visual.kind==="question"
            ? prepared.candidates.find((item)=>item.detectedNumber===visual.number)
            : prepared.baseTexts.find((item)=>item.title?.match(/\d{1,6}/)?.[0]===visual.number);
          if(!target){imageWarnings.push(I.figureUnlinked(String(visual.number)));continue;}
          const key=`${visual.kind}:${target.id}`;
          const group=imageUploads.get(key)??[];
          group.push(async()=>{try{
            const blob=await (await fetch(visual.dataUrl)).blob();
            const extension=blob.type==="image/jpeg"?"jpg":blob.type.split("/")[1];
            const file=new File([blob],`figura-${visual.number}.${extension}`,{type:blob.type});
            await uploadPendingImages(visual.kind==="question"?"candidate":"importBaseText",target.id,[{file,altText:""}],undefined,t);
          }catch{imageWarnings.push(I.figureManual(String(visual.number)));}});
          imageUploads.set(key,group);
        }
      }
      const groups=[...imageUploads.values()];
      for(let index=0;index<groups.length;index+=4)await Promise.all(groups.slice(index,index+4).map(async(group)=>{for(const upload of group)await upload();}));
      const first = payload.imports?.[0] as ImportDetail | undefined;
      setFiles([]);
      setPastedText("");
      const input = document.getElementById("import-files") as HTMLInputElement | null;
      if (input) input.value = "";
      await loadImports(first?.id);
      if(imageWarnings.length)setError(I.figuresManual(imageWarnings.length, imageWarnings.slice(0,2).join(" ")));
      else toast.success(I.prepared(payload.imports.length));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : I.analyzeFailed);
    } finally {
      setProcessing(false);
    }
  }

  async function updateImport(action: string, extra: Record<string, unknown> = {}) {
    if (!selectedImport) return;
    setProcessing(true);
    setError("");
    try {
      const response = await fetch(`/api/imports/${selectedImport.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const payload = await readJson<ImportPayload>(response);
      if (payload.import) acceptImport(payload.import);
      if (action === "confirm" && payload.import) {
        setCompletion({added: Math.max(0,(payload.import.confirmedCount ?? 0)-(selectedImport.confirmedCount ?? 0)),pending:(payload.import.pendingCount ?? 0)+(payload.import.reviewCount ?? 0),failed:!response.ok});
        setStage("conclusion");
      }
      if (!response.ok) throw new Error(payload.error || I.updateFailed);
      await loadImports();
      if (action === "apply-answer-key") {
        setAnswerKeyText("");
        toast.success(I.keyApplied);
      } else if (action === "confirm") {
        toast.success(I.finalized);
      } else if (action === "cancel") {
        if (payload.removed) setSelectedImport(null);
        toast.success(payload.removed ? I.cancelled : I.stagingRemoved);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : I.updateFailed);
    } finally {
      setProcessing(false);
    }
  }

  async function saveSelected(ids=preparationIds) {
    if(!selectedImport||!ids.length)return [];
    setProcessing(true);setError("");setBatchResults([]);
    try{
      const candidates=ids.map((id)=>({id,draft:drafts.current.get(id)?.()}));
      if(candidates.some((item)=>!item.draft))throw new Error(I.reopenDrafts);
      setBatchProgress(I.savingReviews(0, ids.length));
      let processed=0;
      const results=await runImportBatches(candidates,async(chunk)=>{
        const response=await fetch(`/api/imports/${selectedImport.id}/reviews`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({candidates:chunk})});
        return {status:response.status,payload:await readJson<ApiError & {results?:Array<{id:number;ok:boolean;state?:string;reason?:string}>}>(response)};
      },(chunk)=>{processed+=chunk.length;setBatchProgress(I.savingReviews(processed, ids.length));});
      setBatchResults(results);
      setDirtyIds((current)=>current.filter((id)=>!results.some((result)=>result.id===id&&result.ok)));
      try { await loadImport(selectedImport.id); } catch { setError(I.refreshFailed); }
      toast.info(I.reviewsSaved(results.filter((item)=>item.ok).length, ids.length));
      return results;
    }catch(reason){setError(reason instanceof Error?reason.message:I.saveReviewsFailed);return [];}
    finally{setProcessing(false);setBatchProgress("");}
  }

  async function confirmSelected(ids:number[],saveDrafts=false){
    if(!selectedImport||!ids.length)return;
    let ready=ids;
    if(saveDrafts){
      const saved=await saveSelected(ids);
      ready=saved.filter((item)=>item.ok&&item.state==="Revisada").map((item)=>item.id);
      const pending=saved.filter((item)=>item.ok&&item.state!=="Revisada").map((item)=>({id:item.id,ok:false,reason:I.pendingEntities}));
      if(pending.length)setBatchResults((current)=>[...current,...pending]);
      if(!ready.length)return;
    } else if(ids.some((id)=>dirtyIds.includes(id))){setError(I.saveEditsFirst);return;}
    setProcessing(true);setError("");
    try{
      setBatchProgress(I.confirming(0, ready.length));
      let latest:ImportDetail|null=null;
      let processed=0;
      let results=await runImportBatches(ready.map((id)=>({id})),async(chunk)=>{
        const response=await fetch(`/api/imports/${selectedImport.id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"confirm",candidateIds:chunk.map((item)=>item.id)})});
        const payload=await readJson<ImportPayload & {results?:Array<{id:number;state?:string;reason?:string}>}>(response);
        if(payload.import)latest=payload.import;
        return {status:response.status,payload};
      },(chunk)=>{processed+=chunk.length;setBatchProgress(I.confirming(processed, ready.length));});
      // A broken connection can hide a commit. Reconcile once by ID before
      // reporting a failed confirmation; never blindly resend it.
      try {
        latest=await loadImport(selectedImport.id);
        results=results.map((row)=>{
          const persisted=latest?.candidates.find((candidate)=>candidate.id===row.id);
          return !row.ok && persisted?.reviewState==="Importada" && persisted.confirmedQuestionId
            ? {id:row.id,ok:true,state:"Importada"} : row;
        });
      } catch { setError(I.confirmCheckFailed); }
      const failed=results.filter((item)=>!item.ok);
      setBatchResults((previous)=>[
        ...(saveDrafts?previous.filter((item)=>!item.ok):[]),
        ...results,
      ]);
      const added=results.filter((item)=>item.state==="Importada").length;
      if(added)invalidateMeta();
      setCompletion({added,pending:(latest?.pendingCount??0)+(latest?.reviewCount??0),failed:failed.length>0});
      if(!failed.length && (!saveDrafts||ready.length===ids.length))setStage("conclusion");
      void loadImports().catch(()=>{});
      toast.info(I.imported(added, ids.length, failed.length));
    }catch(reason){setError(reason instanceof Error?reason.message:I.confirmFailed);}
    finally{setProcessing(false);setBatchProgress("");}
  }

  function toggleCandidate(id: number, checked: boolean) {
    setSelectedCandidateIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((candidateId) => candidateId !== id),
    );
  }

  const reviewStats = useMemo(() => {
    const candidates = selectedImport?.candidates ?? [];
    return {
      ready: candidates.filter((candidate) => candidate.reviewState === "Revisada").length,
      warnings: candidates.filter((candidate) => candidate.warnings.length > 0 && candidate.reviewState !== "Importada").length,
      duplicates: candidates.filter((candidate) => candidate.duplicateQuestionIds.length > 0 && candidate.reviewState !== "Importada").length,
      imported: candidates.filter((candidate) => candidate.reviewState === "Importada").length,
    };
  }, [selectedImport]);

  const selection = useMemo(
    () => importSelectionState(selectedImport?.candidates ?? [], stage==="review"?preparationIds:selectedCandidateIds, stage==="review"?"review":"conference"),
    [selectedImport, selectedCandidateIds, preparationIds, stage],
  );
  const selectedReady = useMemo(()=>selectedImport?.candidates.filter((candidate)=>preparationIds.includes(candidate.id) && candidate.reviewState==="Revisada").map((candidate)=>candidate.id)??[],[selectedImport,preparationIds]);

  function continueToConference() {
    if (dirtyIds.length) { setError(I.saveBeforeConference(dirtyIds.length)); return; }
    if (!selectedReady.length) { setError(I.selectReviewed); return; }
    setError("");
    setSelectedCandidateIds((current)=>conferenceVisited ? current.filter((id)=>selectedReady.includes(id)) : selectedReady);
    setConferenceVisited(true);
    setStage("conference");
  }

  if (loading) return <p role="status" className="import-loading">{I.loading}</p>;

  return (
    <div data-question-importer="" aria-busy={processing}>
      <PageHeading
        title={I.title}
        description={I.description}
        actions={
          selectedImport ? (
            <Button variant="outline" onClick={() => { ++requestVersion.current; currentImport.current = null; setSelectedImport(null); setSelectedCandidateIds([]); setPreparationIds([]); setStage("review"); }}>
              <Plus /> {I.newImport}
            </Button>
          ) : null
        }
      />

      {error ? (
        <Alert variant="destructive" className="import-feedback" id="import-action-error">
          <AlertTriangle />
          <AlertTitle>{I.actionFailed}</AlertTitle>
          <AlertDescription>{localizeMessage(error, locale)}</AlertDescription>
        </Alert>
      ) : null}
      {batchProgress ? <p role="status" className="mb-4 text-sm text-muted-foreground">{batchProgress}</p> : null}
      {batchResults.some((item)=>!item.ok) ? <Alert className="mb-6" variant="destructive"><AlertTriangle/><AlertTitle>{I.batchResult(batchResults.filter((item)=>item.ok).length, batchResults.filter((item)=>!item.ok).length)}</AlertTitle><AlertDescription><ul className="list-inside list-disc">{groupBatchFailures(batchResults).map(({reason,ids})=><li key={reason}>{I.batchFailure(ids.map((id)=>selectedImport?.candidates.find((candidate)=>candidate.id===id)?.detectedNumber||id).join(", "), localizeMessage(reason, locale))}</li>)}</ul></AlertDescription></Alert> : null}

      {!selectedImport ? (
        <div className="import-entry-grid">
          <section className="import-entry" aria-labelledby="import-entry-title">
            <header className="import-section-heading"><h2 id="import-entry-title">{I.prepareTitle}</h2><p>{I.prepareHint}</p></header>
              <form onSubmit={startImport} className="import-entry-form" aria-describedby={error ? "import-action-error" : undefined}>
                <div className="import-file-field">
                  <Label htmlFor="import-files" className="text-base font-semibold">
                    {I.selectFiles}
                  </Label>
                  <p id="import-file-help" className="mt-1 text-sm text-muted-foreground">
                    {I.filesHint}
                  </p>
                  <Input
                    id="import-files"
                    type="file"
                    accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    multiple
                    className="mt-3 w-full bg-background"
                    aria-describedby="import-file-help"
                    onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                  />
                  {files.length ? (
                    <ul className="import-file-list" aria-label={I.selectedFiles}>
                      {files.map((file) => (
                        <li key={`${file.name}-${file.size}`}><FileText aria-hidden="true"/><span>{file.name}</span></li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div>
                  <Label htmlFor="pasted-text">{I.pasteLabel}</Label>
                  <Textarea
                    id="pasted-text"
                    rows={12}
                    className="mt-2 import-source-text"
                    placeholder={I.pastePlaceholder}
                    value={pastedText}
                    onChange={(event) => setPastedText(event.target.value)}
                  />
                </div>

                <Alert>
                  <ShieldCheck />
                  <AlertTitle>{I.beforeTitle}</AlertTitle>
                  <AlertDescription>
                    {I.beforeHint}
                  </AlertDescription>
                </Alert>

                <Button type="submit" size="lg" disabled={processing}>
                  {processing ? <Loader2 className="animate-spin" /> : <FileCheck2 />}
                  {processing ? I.analyzing : I.prepare}
                </Button>
              </form>
          </section>

          <ImportHistory imports={imports} onOpen={openImport} />
        </div>
      ) : (
        <div className="import-workspace" data-import-stage={stage}>
          <nav aria-label={I.stages} className="import-stages">
            {[["review",I.stageReview],["conference",I.stageConference],["conclusion",I.stageConclusion]].map(([step,label])=><span key={step} aria-current={stage===step?"step":undefined}>{label}</span>)}
          </nav>
          <header className="import-document">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="import-document-name">{selectedImport.originalName}</h2>
                  <Badge className={statusClass(selectedImport.status)} variant="outline">
                    {enumLabel(t, "importStatus", selectedImport.status)}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {I.detected(selectedImport.detectedQuestionCount, formatDate(selectedImport.importedAt))}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button className="w-full sm:w-auto" variant="outline" onClick={() => openImport(selectedImport.id)} disabled={processing}>
                  <RefreshCw /> {I.refresh}
                </Button>
                {stage === "review" ? <Button
                  className="h-auto w-full max-w-full whitespace-normal py-2 text-center sm:w-auto"
                  onClick={continueToConference}
                  disabled={processing || !selectedReady.length || ["Cancelada", "Importado"].includes(selectedImport.status)}
                >
                  <ChevronRight /> {I.continueConference(selectedReady.length)}
                </Button> : stage === "conference" ? <Button
                  className="h-auto w-full max-w-full whitespace-normal py-2 text-center sm:w-auto"
                  onClick={() => void confirmSelected(selectedCandidateIds)}
                  disabled={processing || !selectedCandidateIds.length || ["Cancelada", "Importado"].includes(selectedImport.status)}
                ><Check /> {I.finalize(selectedCandidateIds.length)}</Button> : null}
              </div>
          </header>

          {selectedImport.errorMessage ? (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>{I.reviewNeeded}</AlertTitle>
              <AlertDescription>{localizeMessage(selectedImport.errorMessage, locale)}</AlertDescription>
            </Alert>
          ) : null}

          {stage !== "conclusion" ? <div className="metric-strip">
            <Stat label={I.statReady} value={reviewStats.ready} />
            <Stat label={I.statWarnings} value={reviewStats.warnings} tone="warning" />
            <Stat label={I.statDuplicates} value={reviewStats.duplicates} tone="warning" />
            <Stat label={I.statImported} value={reviewStats.imported} tone="success" />
          </div> : null}

          {stage === "conclusion" ? <section className="import-result" aria-labelledby="import-result-title"><h2 id="import-result-title">{I.resultTitle}</h2><div className="space-y-4">
            <p>{completion?.failed ? I.resultFailed : completion?.pending || selectedImport.pendingCount ? I.resultPartial : I.resultDone}</p>
            <p className="text-sm text-muted-foreground">{I.resultCounts(completion?.added ?? selectedImport.confirmedCount ?? 0, selectedImport.confirmedCount ?? 0, (selectedImport.pendingCount ?? 0) + (selectedImport.reviewCount ?? 0))}</p>
            <div className="flex flex-wrap gap-2"><Button asChild><a href="/bank">{I.viewBank}</a></Button><Button variant="outline" onClick={()=>{currentImport.current=null;setSelectedImport(null);setStage("review");}}>{I.another}</Button>{(selectedImport.pendingCount ?? 0)+(selectedImport.reviewCount ?? 0)>0?<Button variant="secondary" onClick={()=>setStage("review")}>{I.reviewPending}</Button>:null}</div>
          </div></section> : null}

          {stage !== "conclusion" ? <section className="import-selection" aria-label={stage==="review"?I.selectionReview:I.selectionConfirm}>
              <label className="flex min-w-0 items-center gap-3 text-sm font-medium">
                <Checkbox
                  checked={selection.allSelected ? true : selection.someSelected ? "indeterminate" : false}
                  onCheckedChange={(checked) => stage==="review" ? setPreparationIds(checked === true ? selection.applicableIds : []) : setSelectedCandidateIds(checked === true ? selection.applicableIds : [])}
                  disabled={!selection.total}
                  aria-label={stage==="review"?I.selectPrepare:I.selectAllReviewed}
                />
                <span className="min-w-0">{stage==="review"?I.toPrepare:I.toImport}</span>
              </label>
              <span className="text-sm text-muted-foreground sm:ml-auto">
                {I.selectedOf(selection.selectedCount, selection.total)}
              </span>
              {!selection.allSelected && selection.total ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => stage==="review"?setPreparationIds(selection.applicableIds):setSelectedCandidateIds(selection.applicableIds)}
                >
                  {I.selectAll}
                </Button>
              ) : null}
              {selection.selectedCount ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full sm:w-auto"
                  onClick={() => stage==="review"?setPreparationIds([]):setSelectedCandidateIds([])}
                >
                  {I.unselectAll}
                </Button>
              ) : null}
              {stage==="review"&&selection.selectedCount?<><Button type="button" variant="secondary" disabled={processing} onClick={()=>void saveSelected()}>{I.saveSelected}</Button><Button type="button" disabled={processing} onClick={()=>void confirmSelected(preparationIds,true)}>{I.confirmSelected}</Button></>:null}
          </section> : null}

          {stage === "review" ? <><details className="import-answer-key">
            <summary className="text-sm font-medium">{I.separateKey} <span className="ml-2 font-normal text-muted-foreground">{I.optional}</span></summary>
            <div className="import-answer-key-fields">
              <div>
                <Label htmlFor="answer-key">{I.separateKeyLabel}</Label>
                <Textarea
                  id="answer-key"
                  rows={4}
                  className="mt-2 font-mono text-sm"
                  placeholder={I.separateKeyPlaceholder}
                  value={answerKeyText}
                  onChange={(event) => setAnswerKeyText(event.target.value)}
                />
              </div>
              <Button
                variant="secondary"
                onClick={() => updateImport("apply-answer-key", { text: answerKeyText })}
                disabled={processing || !answerKeyText.trim()}
              >
                {I.applyKey}
              </Button>
            </div>
          </details>

          <div className="import-candidate-list" aria-label={I.candidates}>
            {selectedImport.candidates.map((candidate) => (
              <CandidateEditor
                key={candidate.id}
                candidate={candidate}
                disciplines={disciplines}
                baseTexts={selectedImport.baseTexts}
                selected={preparationIds.includes(candidate.id)}
                onSelect={(checked) => setPreparationIds((ids)=>checked?[...new Set([...ids,candidate.id])]:ids.filter((id)=>id!==candidate.id))}
                onSaved={async () => {
                  setDirtyIds((ids)=>ids.filter((id)=>id!==candidate.id));
                  if (conferenceVisited) setSelectedCandidateIds((ids)=>ids.filter((id)=>id!==candidate.id));
                  await loadImport(selectedImport.id);
                }}
                onDirty={() => setDirtyIds((ids)=>ids.includes(candidate.id)?ids:[...ids,candidate.id])}
                onDraft={(value)=>{if(value)drafts.current.set(candidate.id,value);else drafts.current.delete(candidate.id);}}
                onMediaChanged={() => { if(conferenceVisited)setSelectedCandidateIds((ids)=>ids.filter((id)=>id!==candidate.id));void loadImport(selectedImport.id); }}
                onError={setError}
                locked={processing || selectedImport.isFinalized || selectedImport.status === "Cancelada"}
              />
            ))}
          </div>

          {!selectedImport.candidates.length ? (
            <Card className="border-dashed">
              <CardContent className="py-10 text-center text-muted-foreground">
                {I.noneDetected}
              </CardContent>
            </Card>
          ) : null}</> : null}

          {stage === "conference" ? <section className="import-conference" aria-label={I.conference}>
            <p className="text-sm text-muted-foreground">{I.conferenceHint(selectedImport.candidates.filter((candidate)=>candidate.reviewState==="Revisada").length)}</p>
            {selectedImport.candidates.filter((candidate)=>candidate.reviewState==="Revisada").map((candidate)=>{
              const base=selectedImport.baseTexts.find((item)=>item.id===candidate.baseTextCandidateId);
              return <article key={candidate.id} className="import-conference-question">
                <label className="flex items-center gap-3 font-medium"><Checkbox checked={selectedCandidateIds.includes(candidate.id)} onCheckedChange={(value)=>toggleCandidate(candidate.id, value===true)} aria-label={I.importQuestion(String(candidate.detectedNumber||candidate.id))}/><span>{I.question(String(candidate.detectedNumber||candidate.id))}</span></label>
                <p className="break-words text-sm text-muted-foreground">{[candidate.disciplineName,topicLabel(t, candidate.topicName),candidate.subtopic,enumLabel(t, "sourceType", candidate.sourceType),enumLabel(t, "questionStatus", candidate.status),difficultyLabel(t, candidate.difficulty)].filter(Boolean).join(" → ")}</p>
                <p className="import-conference-excerpt">{candidate.statement}</p>
                <p className="text-sm">{I.summary(candidate.options.length, candidate.answerKey||I.keyMissing, candidate.comment?`${enumLabel(t, "commentOrigin", candidate.commentOrigin)} / ${enumLabel(t, "commentReviewStatus", candidate.commentReviewStatus)}`:I.commentMissing, Boolean(base))}</p>
                {candidate.visualReviewRequired?<p className="text-sm text-[var(--warning)]">{I.visualCheck}</p>:null}
                <details><summary className="cursor-pointer text-sm font-medium">{I.viewFull}</summary><div className="import-complete-content">{base?<section className="import-base"><h3>{base.title || I.passage}</h3><p>{base.content}</p></section>:null}<MediaGallery images={base?.images} label={I.passageImages}/><p>{candidate.statement}</p><MediaGallery images={candidate.images} label={I.questionImages}/>{candidate.options.map((option)=><div className="read-only-option" key={option.label}><strong className="answer-marker">{option.label})</strong><span>{option.content}</span></div>)}{candidate.comment?<p>{I.commentPrefix(candidate.comment)}</p>:null}</div></details>
              </article>;
            })}
            <Button variant="outline" onClick={()=>setStage("review")}>{I.backToReview}</Button>
          </section> : null}

          {stage !== "conclusion" && selectedImport.status !== "Cancelada" && selectedImport.status !== "Importado" ? (
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setConfirmCancel(true)} disabled={processing}>
                {I.cancelImport}
              </Button>
            </div>
          ) : null}
        </div>
      )}
      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent data-import-dialog=""><AlertDialogHeader><AlertDialogTitle>{I.discardTitle}</AlertDialogTitle><AlertDialogDescription>{I.discardBody}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{I.keepReviewing}</AlertDialogCancel><AlertDialogAction onClick={() => updateImport("cancel")}>{I.discard}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ImportHistory({
  imports,
  onOpen,
}: {
  imports: ImportSummary[];
  onOpen: (id: number) => void;
}) {
  const { t, formatDateTime: formatDate } = useI18n();
  const I = t.importer;
  return (
    <aside className="import-history" aria-labelledby="import-history-title">
      <header className="import-section-heading"><h2 id="import-history-title">{I.recent}</h2></header>
      <div>
        {imports.filter((item) => item.sourceKind !== "Gabarito").length ? (
          <div className="divide-y">
            {imports
              .filter((item) => item.sourceKind !== "Gabarito")
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="import-history-item"
                  onClick={() => onOpen(item.id)}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                    <FileText className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="import-history-name">{item.originalName}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {I.recentItem(item.detectedQuestionCount, formatDate(item.importedAt))}
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              ))}
          </div>
        ) : (
          <p className="p-6 text-sm text-muted-foreground">{I.noImports}</p>
        )}
      </div>
    </aside>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warning" | "success" }) {
  return (
    <div className="import-stat">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={`mt-1 text-2xl font-medium tabular-nums ${tone === "warning" ? "text-[var(--warning)]" : tone === "success" ? "text-[var(--success)]" : "text-foreground"}`}>
          {value}
        </p>
    </div>
  );
}

function CandidateEditor({
  candidate,
  disciplines,
  baseTexts,
  selected,
  onSelect,
  onSaved,
  onDirty,
  onDraft,
  onMediaChanged,
  onError,
  locked,
}: {
  candidate: ImportCandidate;
  disciplines: Discipline[];
  baseTexts: ImportBaseText[];
  selected: boolean;
  onSelect: (checked: boolean) => void;
  onSaved: () => Promise<void>;
  onDirty: () => void;
  onDraft: (value:(()=>Record<string,unknown>)|null)=>void;
  onMediaChanged: () => void;
  onError: (message: string) => void;
  locked: boolean;
}) {
  const { t } = useI18n();
  const I = t.importer;
  const C = t.catalog;
  const [draft, setDraft] = useState(candidate);
  const [yearText, setYearText] = useState(candidate.year ? String(candidate.year) : "");
  useEffect(()=>{onDraft(()=>({...draft,year:yearText}));return ()=>onDraft(null);},[draft,yearText,onDraft]);
  const [previousCandidate, setPreviousCandidate] = useState(candidate);
  if (previousCandidate !== candidate) {
    setDraft(mergeCandidateDraft(draft, previousCandidate, candidate));
    setYearText(mergeCandidateYearText(yearText, previousCandidate.year, candidate.year));
    setPreviousCandidate(candidate);
  }
  const [entityToLink, setEntityToLink] = useState<{kind:string;value:string} | null>(null);
  const [linkAll, setLinkAll] = useState(true);
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState(["Revisada", "Importada", "Descartada", "Removida"].includes(candidate.reviewState));
  const inactive = locked || isOneOf(CLOSED_CANDIDATE_STATES, candidate.reviewState);
  const selectedBaseText = baseTexts.find((baseText) => baseText.id === draft.baseTextCandidateId);
  const entityEdits = (["disciplineId", "topicId", "topicName", "subtopicId", "subtopic", "board", "organization", "contest", "role", "difficulty"] as const).some((key)=>draft[key] !== candidate[key]);

  function update<K extends keyof ImportCandidate>(key: K, value: ImportCandidate[K]) {
    onDirty();
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateOption(index: number, content: string) {
    update(
      "options",
      draft.options.map((option, optionIndex) =>
        optionIndex === index ? { ...option, content } : option,
      ),
    );
  }

  function addOption() {
    const label = String.fromCharCode(65 + draft.options.length);
    update("options", [
      ...draft.options,
      { label, content: "", position: draft.options.length },
    ]);
  }

  function removeOption(index: number) {
    onDirty();
    setDraft((current) => ({ ...current, ...removeQuestionOption(current.options, index, current.answerKey ?? null) }));
  }

  async function save(action?: "remove") {
    onError("");
    const year = parseQuestionYear(yearText);
    if (!action && year === undefined) {
      onError(I.yearInvalid);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/import-candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action ? { action } : {...draft, action:"review", year}),
      });
      const payload = await readJson<ApiError & {state?:string}>(response);
      if (!response.ok) throw new Error(payload.error || I.saveFailed);
      toast.success(action === "remove" ? I.candidateRemoved : payload.state === "Pendente" ? I.editsSaved : I.reviewSaved);
      await onSaved();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : I.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  async function createAndLink(kind: string, value: string, applyAll: boolean) {
    setSaving(true); onError("");
    try {
      const response = await fetch(`/api/import-candidates/${candidate.id}/entities`, { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({kind,value,applyAll}) });
      const payload = await response.json() as {error?:string;linked?:number};
      if(!response.ok) throw new Error(payload.error);
      window.dispatchEvent(new Event("bank-meta-changed"));
      toast.success(I.linked(value, payload.linked ?? 0));
      onMediaChanged();
    } catch(reason) { onError(reason instanceof Error?reason.message:I.linkFailed); }
    finally { setSaving(false); }
  }

  return (
    <article data-review={candidate.reviewState} className="review-candidate import-candidate" aria-labelledby={`candidate-title-${candidate.id}`}>
      <header className="import-candidate-heading">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3 [&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:whitespace-normal [&_[data-slot=badge]]:break-words">
          <Checkbox
            id={`select-candidate-${candidate.id}`}
            checked={selected}
            onCheckedChange={(value) => onSelect(Boolean(value))}
            disabled={inactive}
            aria-label={I.selectCandidate(String(candidate.detectedNumber || candidate.id))}
          />
          <h3 id={`candidate-title-${candidate.id}`}><Label htmlFor={`select-candidate-${candidate.id}`}>{I.question(String(candidate.detectedNumber || I.noNumber))}</Label></h3>
          <Badge variant={candidate.reviewState === "Importada" ? "default" : "secondary"}>
            {enumLabel(t, "importStatus", candidate.reviewState)}
          </Badge>
          {candidate.answerKey === "ANULADA" ? <Badge variant="destructive">{I.annulled}</Badge> : null}
          {candidate.comment ? <Badge variant="outline">{I.commented}</Badge> : null}
          {candidate.duplicateQuestionIds.length ? (
            <Badge className="tone-warning" variant="outline">
              {I.possibleDuplicate}
            </Badge>
          ) : null}
          <Button type="button" variant="ghost" size="sm" className="ml-auto" aria-expanded={!collapsed} aria-controls={`editor-${candidate.id}`} onClick={()=>setCollapsed((value)=>!value)}>{collapsed ? I.openQuestion : I.collapse}</Button>
        </div>
        {collapsed ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{draft.statement}</p> : null}
      </header>
      <div id={`editor-${candidate.id}`} className="import-editor-content" hidden={collapsed}>
      <div className="import-candidate-body">
        {candidate.warnings.length && !inactive ? (
          <Alert>
            <AlertTriangle />
            <AlertTitle>{I.checkFirst}</AlertTitle>
            <AlertDescription>{candidate.warnings.join(" ")}</AlertDescription>
          </Alert>
        ) : null}

        {candidate.conflicts?.length ? <Alert variant="destructive"><AlertTriangle/><AlertTitle>{I.metadataConflict}</AlertTitle><AlertDescription>{candidate.conflicts.map((item)=>`${item.field}: ${item.values.join(" × ")}`).join("; ")}</AlertDescription></Alert>:null}

        {candidate.visualReviewRequired ? <Alert><AlertTriangle/><AlertTitle>{I.visualTitle}</AlertTitle><AlertDescription>{I.visualBody}</AlertDescription></Alert>:null}
        {!inactive?<MediaEditor owner="candidate" id={candidate.id} initialImages={candidate.images} onChanged={onMediaChanged}/>:<MediaGallery images={candidate.images} label={I.candidateImages}/>}

        {candidate.missingEntities?.length ? <section className="tone-warning min-w-0 rounded-lg border p-4"><h3 className="font-medium">{I.missingTitle}</h3><p className="mt-1 text-sm">{I.missingHint}</p><div className="mt-3">{candidate.missingEntities.map((entry)=><div className="entity-to-link" key={`${entry.kind}-${entry.normalized}`}><div><p className="text-xs font-semibold">{({discipline:C.subject,topic:C.topic,subtopic:C.subtopic,board:C.board,organization:C.organization,contest:C.contest,role:C.role,difficulty:C.difficulty} as Record<string,string>)[entry.kind] || entry.kind}</p><p className="mt-1 text-sm leading-6">{entry.value}</p></div><Button type="button" size="sm" variant="outline" aria-label={I.createLinkLabel(entry.value)} onClick={()=>{ setEntityToLink(entry); setLinkAll(true); }} disabled={saving || inactive || entityEdits}><Plus className="shrink-0"/>{I.createLink}</Button></div>)}</div></section>:null}

        <div>
          <Label htmlFor={`statement-${candidate.id}`}>{I.statement}</Label>
          <Textarea
            id={`statement-${candidate.id}`}
            rows={5}
            className="mt-2"
            value={draft.statement}
            onChange={(event) => update("statement", event.target.value)}
            disabled={inactive}
          />
        </div>

        {selectedBaseText ? (
          <section className="import-base" aria-label={I.sharedPassage}>
            <h4>{selectedBaseText.title || I.passage}</h4>
            <p className="import-base-context">{I.sharedContent}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
              {selectedBaseText.content}
            </p>
            {!inactive && !selectedBaseText.confirmedBaseTextId?<MediaEditor owner="importBaseText" id={selectedBaseText.id} initialImages={selectedBaseText.images} onChanged={onMediaChanged}/>:<MediaGallery images={selectedBaseText.images} label={I.passageImages}/>}
          </section>
        ) : null}

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Label>{I.options}</Label>
            {!inactive ? (
              <Button type="button" variant="outline" size="sm" onClick={addOption} disabled={draft.options.length >= 26}>
                <Plus /> Alternativa
              </Button>
            ) : null}
          </div>
          {draft.options.map((option, index) => (
            <div key={`${option.label}-${index}`} className="import-option">
              <span className="import-option-marker">
                {option.label}
              </span>
              <Textarea
                className="min-w-0"
                rows={2}
                value={option.content}
                onChange={(event) => updateOption(index, event.target.value)}
                disabled={inactive}
                aria-label={I.option(option.label)}
              />
              {!inactive && draft.options.length > 2 ? (
                <Button type="button" variant="ghost" size="icon" onClick={() => removeOption(index)} aria-label={I.removeOption(option.label)}>
                  <Trash2 />
                </Button>
              ) : null}
            </div>
          ))}
        </div>

        <div>
          <Label htmlFor={`comment-${candidate.id}`}>{I.comment}</Label>
          <Textarea
            id={`comment-${candidate.id}`}
            rows={7}
            className="mt-2"
            placeholder={I.notAvailable}
            value={draft.comment || ""}
            onChange={(event) => update("comment", event.target.value || null)}
            disabled={inactive}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {I.commentHint}
          </p>
        </div>

        <div className="import-fields">
          <SelectField label={I.commentOrigin}>
            <Select value={draft.commentOrigin} onValueChange={(value) => update("commentOrigin", value)} disabled={inactive}>
              <SelectTrigger aria-label={I.commentOrigin}><SelectValue>{enumLabel(t, "commentOrigin", draft.commentOrigin)}</SelectValue></SelectTrigger>
              <SelectContent data-import-select="">
                {['Material original', 'Elaborado pelo professor', 'ChatGPT', 'Manual', 'Não informada'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "commentOrigin", item)}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label={I.commentStatus}>
            <Select value={draft.commentReviewStatus} onValueChange={(value) => update("commentReviewStatus", value)} disabled={inactive}>
              <SelectTrigger aria-label={I.commentStatus}><SelectValue>{enumLabel(t, "commentReviewStatus", draft.commentReviewStatus)}</SelectValue></SelectTrigger>
              <SelectContent data-import-select="">
                {['Não revisado', 'Revisado'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "commentReviewStatus", item)}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
        </div>

        <div className="import-fields import-fields-wide">
          <SelectField label={I.answerKey}>
            <Select
              value={draft.answerKey || EMPTY_VALUE}
              onValueChange={(value) => update("answerKey", value === EMPTY_VALUE ? null : value)}
              disabled={inactive}
            >
              <SelectTrigger aria-label={I.answerKey}><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>{I.notIdentified}</SelectItem>
                {draft.options.map((option) => <SelectItem key={option.label} value={option.label}>{option.label}</SelectItem>)}
                <SelectItem value="ANULADA">{I.annulled}</SelectItem>
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label={I.subject}>
            <Select
              value={draft.disciplineId ? String(draft.disciplineId) : EMPTY_VALUE}
              onValueChange={(value) => {onDirty();setDraft((current) => ({...current, disciplineId: value === EMPTY_VALUE ? null : Number(value), topicId:null, topicName:null, subtopicId:null, subtopic:null}));}}
              disabled={inactive}
            >
              <SelectTrigger aria-label={I.subject}><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>{I.unclassified}</SelectItem>
                {disciplines.map((discipline) => <SelectItem key={discipline.id} value={String(discipline.id)}>{discipline.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label={I.passage}>
            <Select
              value={draft.baseTextCandidateId ? String(draft.baseTextCandidateId) : EMPTY_VALUE}
              onValueChange={(value) => update("baseTextCandidateId", value === EMPTY_VALUE ? null : Number(value))}
              disabled={inactive}
            >
              <SelectTrigger aria-label={I.passage}><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>{I.noPassage}</SelectItem>
                {baseTexts.map((baseText) => <SelectItem key={baseText.id} value={String(baseText.id)}>{baseText.title || `Texto ${baseText.id}`}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label={I.questionSource}>
            <Select value={draft.sourceType} onValueChange={(value) => update("sourceType", value)} disabled={inactive}>
              <SelectTrigger aria-label={I.questionSource}><SelectValue>{enumLabel(t, "sourceType", draft.sourceType)}</SelectValue></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value="Oficial">{enumLabel(t, "sourceType", "Oficial")}</SelectItem>
                <SelectItem value="Material externo">{enumLabel(t, "sourceType", "Material externo")}</SelectItem>
                <SelectItem value="Manual">{enumLabel(t, "sourceType", "Manual")}</SelectItem>
                <SelectItem value="Gerada por IA">{enumLabel(t, "sourceType", "Gerada por IA")}</SelectItem>
              </SelectContent>
            </Select>
          </SelectField>
        </div>

        <div className="import-fields">
          <SelectField label={I.classificationConfidence}>
            <Select
              value={draft.classificationConfidence}
              onValueChange={(value) => update("classificationConfidence", value)}
              disabled={inactive}
            >
              <SelectTrigger aria-label={I.classificationConfidence}><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                {CLASSIFICATION_CONFIDENCES.map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "level", item)}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <div className="rounded-xl border bg-muted/25 p-3 text-sm">
            <p className="font-medium">
              {draft.classificationMethod === "Automática"
                ? I.automaticRules
                : enumLabel(t, "classificationMethod", draft.classificationMethod)}
            </p>
            <p className="mt-1 text-muted-foreground">
              {draft.classificationReviewRequired
                ? I.reviewRequired
                : draft.classificationMethod === "Automática"
                  ? I.autoHigh
                  : I.alreadyConfirmed}
            </p>
          </div>
        </div>

        <SelectField label={I.questionStatus}><Select value={draft.status || "Ativa"} onValueChange={(value)=>update("status",value)} disabled={inactive}><SelectTrigger aria-label={I.questionStatus}><SelectValue>{enumLabel(t, "questionStatus", draft.status)}</SelectValue></SelectTrigger><SelectContent data-import-select="">{['Ativa','Anulada','Desatualizada','Sem gabarito','Em revisão'].map((value)=><SelectItem key={value} value={value}>{enumLabel(t, "questionStatus", value)}</SelectItem>)}</SelectContent></Select></SelectField>
        <details className="import-metadata">
          <summary className="cursor-pointer text-sm font-medium">{I.metadata}</summary>
          <p className="mt-3 text-xs text-muted-foreground">{I.structure(`${candidate.confidence}%`, enumLabel(t, "classificationMethod", candidate.classificationMethod), enumLabel(t, "level", candidate.classificationConfidence))}</p>
          <div className="import-fields import-fields-wide mt-4">
            <InputField label={I.number} value={draft.detectedNumber || ""} onChange={(value) => update("detectedNumber", value)} disabled={inactive} />
            <InputField label={C.board} value={draft.board || ""} onChange={(value) => update("board", value)} disabled={inactive} />
            <InputField label={C.organization} value={draft.organization || ""} onChange={(value) => update("organization", value)} disabled={inactive} />
            <div><Label htmlFor={`import-year-${candidate.id}`}>{I.year}</Label><Input id={`import-year-${candidate.id}`} inputMode="numeric" maxLength={4} placeholder={I.yearPlaceholder} className="mt-2 bg-background" value={yearText} onChange={(event)=>{onDirty();setYearText(event.target.value);}} disabled={inactive} /></div>
            <InputField label={I.contestExam} value={draft.contest || ""} onChange={(value) => update("contest", value)} disabled={inactive} />
            <InputField label={C.difficulty} value={draft.difficulty || ""} onChange={(value) => update("difficulty", value)} disabled={inactive} />
            <InputField label={C.role} value={draft.role || ""} onChange={(value) => update("role", value)} disabled={inactive} />
            <InputField label={C.topic} value={draft.topicName || ""} onChange={(value) => {onDirty();setDraft((current)=>({...current,topicName:value,topicId:null,subtopicId:null,subtopic:null}));}} disabled={inactive} />
            <InputField label={C.subtopic} value={draft.subtopic || ""} onChange={(value) => {onDirty();setDraft((current)=>({...current,subtopic:value,subtopicId:null}));}} disabled={inactive} />
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.transcriptionCorrected}
              onCheckedChange={(value) => update("transcriptionCorrected", Boolean(value))}
              disabled={inactive}
            />
            {I.transcription}
          </label>
        </details>

        {candidate.duplicateQuestionIds.length && !inactive ? (
          <div className="import-duplicate tone-warning">
            <Label>{I.duplicateDecision}</Label>
            <Select
              value={draft.duplicateDecision || EMPTY_VALUE}
              onValueChange={(value) => update("duplicateDecision", value === EMPTY_VALUE ? null : value)}
            >
              <SelectTrigger className="mt-2 max-w-md bg-background" aria-label={I.duplicateDecision}><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>{I.chooseFirst}</SelectItem>
                <SelectItem value="manter">{I.keepBoth}</SelectItem>
                <SelectItem value="descartar">{I.discardNew}</SelectItem>
                <SelectItem value="substituir">{I.replaceExisting}</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-2 text-xs text-muted-foreground">{I.similar(candidate.duplicateQuestionIds.join(", "))}</p>
          </div>
        ) : null}

        {!inactive ? (
          <div className="flex flex-wrap justify-end gap-2 border-t pt-5">
            <Button type="button" variant="ghost" onClick={() => save("remove")} disabled={saving}>
              <Trash2 /> {I.removeCandidate}
            </Button>
            <Button type="button" onClick={() => save()} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}
              {saving ? I.saving : I.saveReview}
            </Button>
          </div>
        ) : null}
      </div>
      </div>
      <AlertDialog open={Boolean(entityToLink)} onOpenChange={(open) => !open && setEntityToLink(null)}>
        <AlertDialogContent data-import-dialog="" className="min-w-0"><AlertDialogHeader><AlertDialogTitle>{I.linkTitle}</AlertDialogTitle><AlertDialogDescription className="break-words">{I.linkBody(entityToLink?.value ?? "")}</AlertDialogDescription></AlertDialogHeader>
          <label className="flex items-start gap-3 text-sm"><Checkbox checked={linkAll} onCheckedChange={(checked) => setLinkAll(checked === true)} /><span>{I.linkAll}</span></label>
          <AlertDialogFooter><AlertDialogCancel>{I.cancel}</AlertDialogCancel><AlertDialogAction onClick={() => { if (entityToLink) void createAndLink(entityToLink.kind, entityToLink.value, linkAll); }}>{I.createLink}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

function SelectField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><Label>{label}</Label><div className="mt-2">{children}</div></div>;
}

function InputField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <Input aria-label={label} className="mt-2 bg-background" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} />
    </div>
  );
}
