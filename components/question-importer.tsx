"use client";

import "./question-importer.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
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
import { MediaEditor, uploadPendingImages } from "@/components/media-editor";
import { MediaGallery } from "@/components/media-gallery";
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
import { PageHeading } from "@/components/page-heading";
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(`${value.replace(" ", "T")}Z`));
}

export function QuestionImporter() {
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
    if (!response.ok) throw new Error(payload.error || "Não foi possível carregar as importações.");
    setImports(payload.imports);
    if (selectId) await loadImport(selectId);
  }

  async function loadImport(id: number) {
    const version = ++requestVersion.current;
    const response = await fetch(`/api/imports/${id}`, { cache: "no-store" });
    const payload = await readJson<ImportPayload>(response);
    if (!response.ok) throw new Error(payload.error || "Não foi possível abrir a revisão.");
    if (!payload.import) throw new Error("A importação não está mais disponível.");
    if (version === requestVersion.current) acceptImport(payload.import);
    return payload.import;
  }

  function acceptImport(next: ImportDetail) {
    const previous = currentImport.current;
    let saved: { preparationIds?: number[]; selectedCandidateIds?: number[]; stage?: "review"|"conference"|"conclusion"; conferenceVisited?: boolean } | null = null;
    if (previous?.id !== next.id) {
      try { saved = JSON.parse(sessionStorage.getItem(`import-selection:${next.id}`) || "null"); } catch { /* Sessão antiga inválida. */ }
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
    void loadImport(id).catch((reason) => setError(reason.message || "Não foi possível abrir a revisão."));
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
      .catch((reason) => setError(reason.message || "Não foi possível preparar a importação."))
      .finally(() => active && setLoading(false));
    const refreshMeta = () => {
      invalidateMeta();getMeta().then((payload) => {if (active) setDisciplines(payload.disciplines);}).catch((reason) => active && setError(reason.message));
    };
    window.addEventListener("bank-meta-changed", refreshMeta);
    return () => {
      window.removeEventListener("bank-meta-changed", refreshMeta);
      active = false;
    };
  }, []);

  async function startImport(event: FormEvent) {
    event.preventDefault();
    if (!files.length && !pastedText.trim()) {
      setError("Selecione um arquivo ou cole o conteúdo das questões.");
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
                  : "O conteúdo não pôde ser extraído.",
            },
      );
      if (pastedText.trim()) items.push({ text: pastedText.trim(), type: "text/plain", size: pastedText.length });
      const response = await fetch("/api/imports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const payload = await readJson<CreatedImportsPayload>(response);
      if (!response.ok) throw new Error(payload.error || "Não foi possível analisar os documentos.");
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
          if(!target){imageWarnings.push(`Não foi possível associar a figura do bloco ${visual.number}.`);continue;}
          const key=`${visual.kind}:${target.id}`;
          const group=imageUploads.get(key)??[];
          group.push(async()=>{try{
            const blob=await (await fetch(visual.dataUrl)).blob();
            const extension=blob.type==="image/jpeg"?"jpg":blob.type.split("/")[1];
            const file=new File([blob],`figura-${visual.number}.${extension}`,{type:blob.type});
            await uploadPendingImages(visual.kind==="question"?"candidate":"importBaseText",target.id,[{file,altText:""}]);
          }catch{imageWarnings.push(`A figura do bloco ${visual.number} precisa ser anexada manualmente na revisão.`);}});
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
      if(imageWarnings.length)setError(`${imageWarnings.length} figura(s) exigem associação manual. ${imageWarnings.slice(0,2).join(" ")}`);
      else toast.success(`${payload.imports.length} documento(s) preparado(s) para revisão.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível analisar os documentos.");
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
      if (!response.ok) throw new Error(payload.error || "Não foi possível atualizar a importação.");
      await loadImports();
      if (action === "apply-answer-key") {
        setAnswerKeyText("");
        toast.success("Gabarito relacionado às questões reconhecidas.");
      } else if (action === "confirm") {
        toast.success("Finalização concluída. Confira o resultado da importação.");
      } else if (action === "cancel") {
        if (payload.removed) setSelectedImport(null);
        toast.success(payload.removed ? "Importação cancelada e staging removido." : "Staging pendente removido; questões já efetivadas foram preservadas.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar a importação.");
    } finally {
      setProcessing(false);
    }
  }

  async function saveSelected(ids=preparationIds) {
    if(!selectedImport||!ids.length)return [];
    setProcessing(true);setError("");setBatchResults([]);
    try{
      const candidates=ids.map((id)=>({id,draft:drafts.current.get(id)?.()}));
      if(candidates.some((item)=>!item.draft))throw new Error("Reabra a revisão para recuperar os rascunhos das candidatas.");
      setBatchProgress(`Salvando revisões: 0 de ${ids.length}`);
      let processed=0;
      const results=await runImportBatches(candidates,async(chunk)=>{
        const response=await fetch(`/api/imports/${selectedImport.id}/reviews`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({candidates:chunk})});
        return {status:response.status,payload:await readJson<ApiError & {results?:Array<{id:number;ok:boolean;state?:string;reason?:string}>}>(response)};
      },(chunk)=>{processed+=chunk.length;setBatchProgress(`Salvando revisões: ${processed} de ${ids.length}`);});
      setBatchResults(results);
      setDirtyIds((current)=>current.filter((id)=>!results.some((result)=>result.id===id&&result.ok)));
      try { await loadImport(selectedImport.id); } catch { setError("As revisões foram processadas, mas a atualização da tela falhou. Atualize a importação para conferir o estado salvo."); }
      toast.info(`${results.filter((item)=>item.ok).length} de ${ids.length} revisões salvas.`);
      return results;
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar as revisões.");return [];}
    finally{setProcessing(false);setBatchProgress("");}
  }

  async function confirmSelected(ids:number[],saveDrafts=false){
    if(!selectedImport||!ids.length)return;
    let ready=ids;
    if(saveDrafts){
      const saved=await saveSelected(ids);
      ready=saved.filter((item)=>item.ok&&item.state==="Revisada").map((item)=>item.id);
      const pending=saved.filter((item)=>item.ok&&item.state!=="Revisada").map((item)=>({id:item.id,ok:false,reason:"Revisão salva, mas ainda há entidades ou disciplina pendentes. Resolva-as antes de importar."}));
      if(pending.length)setBatchResults((current)=>[...current,...pending]);
      if(!ready.length)return;
    } else if(ids.some((id)=>dirtyIds.includes(id))){setError("Salve as edições pendentes antes de importar.");return;}
    setProcessing(true);setError("");
    try{
      setBatchProgress(`Confirmando questões: 0 de ${ready.length}`);
      let latest:ImportDetail|null=null;
      let processed=0;
      let results=await runImportBatches(ready.map((id)=>({id})),async(chunk)=>{
        const response=await fetch(`/api/imports/${selectedImport.id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"confirm",candidateIds:chunk.map((item)=>item.id)})});
        const payload=await readJson<ImportPayload & {results?:Array<{id:number;state?:string;reason?:string}>}>(response);
        if(payload.import)latest=payload.import;
        return {status:response.status,payload};
      },(chunk)=>{processed+=chunk.length;setBatchProgress(`Confirmando questões: ${processed} de ${ready.length}`);});
      // A broken connection can hide a commit. Reconcile once by ID before
      // reporting a failed confirmation; never blindly resend it.
      try {
        latest=await loadImport(selectedImport.id);
        results=results.map((row)=>{
          const persisted=latest?.candidates.find((candidate)=>candidate.id===row.id);
          return !row.ok && persisted?.reviewState==="Importada" && persisted.confirmedQuestionId
            ? {id:row.id,ok:true,state:"Importada"} : row;
        });
      } catch { setError("A confirmação foi processada, mas não foi possível conferir o estado final. Atualize a importação antes de repetir a ação."); }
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
      toast.info(`${added} de ${ids.length} questões importadas${failed.length?`; ${failed.length} pendente(s)`:""}.`);
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível confirmar a seleção.");}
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
    if (dirtyIds.length) { setError(`Salve ${dirtyIds.length} questão(ões) com edições pendentes antes de conferir.`); return; }
    if (!selectedReady.length) { setError("Selecione pelo menos uma questão revisada para a conferência."); return; }
    setError("");
    setSelectedCandidateIds((current)=>conferenceVisited ? current.filter((id)=>selectedReady.includes(id)) : selectedReady);
    setConferenceVisited(true);
    setStage("conference");
  }

  if (loading) return <p role="status" className="import-loading">Carregando importações…</p>;

  return (
    <div data-question-importer="" aria-busy={processing}>
      <PageHeading
        title="Importar questões"
        description="Prepare os documentos, revise o conteúdo extraído e confirme as questões selecionadas para o Banco."
        actions={
          selectedImport ? (
            <Button variant="outline" onClick={() => { ++requestVersion.current; currentImport.current = null; setSelectedImport(null); setSelectedCandidateIds([]); setPreparationIds([]); setStage("review"); }}>
              <Plus /> Nova importação
            </Button>
          ) : null
        }
      />

      {error ? (
        <Alert variant="destructive" className="import-feedback" id="import-action-error">
          <AlertTriangle />
          <AlertTitle>Ação não concluída</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {batchProgress ? <p role="status" className="mb-4 text-sm text-muted-foreground">{batchProgress}</p> : null}
      {batchResults.some((item)=>!item.ok) ? <Alert className="mb-6" variant="destructive"><AlertTriangle/><AlertTitle>Resultado da seleção: {batchResults.filter((item)=>item.ok).length} concluída(s), {batchResults.filter((item)=>!item.ok).length} pendente(s)</AlertTitle><AlertDescription><ul className="list-inside list-disc">{groupBatchFailures(batchResults).map(({reason,ids})=><li key={reason}>Questão(ões) {ids.map((id)=>selectedImport?.candidates.find((candidate)=>candidate.id===id)?.detectedNumber||id).join(", ")}: {reason}</li>)}</ul></AlertDescription></Alert> : null}

      {!selectedImport ? (
        <div className="import-entry-grid">
          <section className="import-entry" aria-labelledby="import-entry-title">
            <header className="import-section-heading"><h2 id="import-entry-title">Preparar documentos</h2><p>Esta ação prepara a revisão em staging. As questões só entram no Banco após a confirmação.</p></header>
              <form onSubmit={startImport} className="import-entry-form" aria-describedby={error ? "import-action-error" : undefined}>
                <div className="import-file-field">
                  <Label htmlFor="import-files" className="text-base font-semibold">
                    Selecione um ou vários documentos
                  </Label>
                  <p id="import-file-help" className="mt-1 text-sm text-muted-foreground">
                    TXT, PDF com camada de texto ou DOCX · questão, gabarito e comentário podem estar no mesmo arquivo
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
                    <ul className="import-file-list" aria-label="Arquivos selecionados">
                      {files.map((file) => (
                        <li key={`${file.name}-${file.size}`}><FileText aria-hidden="true"/><span>{file.name}</span></li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div>
                  <Label htmlFor="pasted-text">Ou cole o conteúdo</Label>
                  <Textarea
                    id="pasted-text"
                    rows={12}
                    className="mt-2 import-source-text"
                    placeholder={"# QUESTÃO 1\nEnunciado...\nA) Alternativa...\nB) Alternativa...\n\n**Gabarito: B**\n\n**Comentário:**\nExplicação completa..."}
                    value={pastedText}
                    onChange={(event) => setPastedText(event.target.value)}
                  />
                </div>

                <Alert>
                  <ShieldCheck />
                  <AlertTitle>Antes de importar</AlertTitle>
                  <AlertDescription>
                    Confira as questões na revisão antes de adicioná-las ao banco. PDFs escaneados precisam de texto reconhecível para serem importados.
                  </AlertDescription>
                </Alert>

                <Button type="submit" size="lg" disabled={processing}>
                  {processing ? <Loader2 className="animate-spin" /> : <FileCheck2 />}
                  {processing ? "Analisando documentos..." : "Preparar para revisão"}
                </Button>
              </form>
          </section>

          <ImportHistory imports={imports} onOpen={openImport} />
        </div>
      ) : (
        <div className="import-workspace" data-import-stage={stage}>
          <nav aria-label="Etapas da importação" className="import-stages">
            {[["review","1. Revisão"],["conference","2. Conferência"],["conclusion","3. Conclusão"]].map(([step,label])=><span key={step} aria-current={stage===step?"step":undefined}>{label}</span>)}
          </nav>
          <header className="import-document">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="import-document-name">{selectedImport.originalName}</h2>
                  <Badge className={statusClass(selectedImport.status)} variant="outline">
                    {selectedImport.status}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selectedImport.detectedQuestionCount} questão(ões) detectada(s) · {formatDate(selectedImport.importedAt)}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button className="w-full sm:w-auto" variant="outline" onClick={() => openImport(selectedImport.id)} disabled={processing}>
                  <RefreshCw /> Atualizar
                </Button>
                {stage === "review" ? <Button
                  className="h-auto w-full max-w-full whitespace-normal py-2 text-center sm:w-auto"
                  onClick={continueToConference}
                  disabled={processing || !selectedReady.length || ["Cancelada", "Importado"].includes(selectedImport.status)}
                >
                  <ChevronRight /> Continuar para conferência ({selectedReady.length})
                </Button> : stage === "conference" ? <Button
                  className="h-auto w-full max-w-full whitespace-normal py-2 text-center sm:w-auto"
                  onClick={() => void confirmSelected(selectedCandidateIds)}
                  disabled={processing || !selectedCandidateIds.length || ["Cancelada", "Importado"].includes(selectedImport.status)}
                ><Check /> Finalizar importação ({selectedCandidateIds.length})</Button> : null}
              </div>
          </header>

          {selectedImport.errorMessage ? (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>Revisão necessária</AlertTitle>
              <AlertDescription>{selectedImport.errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          {stage !== "conclusion" ? <div className="metric-strip">
            <Stat label="Prontas após revisão" value={reviewStats.ready} />
            <Stat label="Com avisos" value={reviewStats.warnings} tone="warning" />
            <Stat label="Possíveis duplicatas" value={reviewStats.duplicates} tone="warning" />
            <Stat label="Já importadas" value={reviewStats.imported} tone="success" />
          </div> : null}

          {stage === "conclusion" ? <section className="import-result" aria-labelledby="import-result-title"><h2 id="import-result-title">Resultado da importação</h2><div className="space-y-4">
            <p>{completion?.failed ? "A finalização encontrou uma falha; as questões ainda pendentes permanecem na revisão." : completion?.pending || selectedImport.pendingCount ? "As questões confirmadas entraram no Banco. As pendentes permanecem no staging." : "As questões selecionadas foram adicionadas ao Banco de Questões."}</p>
            <p className="text-sm text-muted-foreground">{completion?.added ?? selectedImport.confirmedCount ?? 0} adicionada(s) nesta finalização · {selectedImport.confirmedCount ?? 0} importada(s) ao todo · {(selectedImport.pendingCount ?? 0) + (selectedImport.reviewCount ?? 0)} ainda pendente(s).</p>
            <div className="flex flex-wrap gap-2"><Button asChild><a href="/banco">Ver no Banco de Questões</a></Button><Button variant="outline" onClick={()=>{currentImport.current=null;setSelectedImport(null);setStage("review");}}>Fazer nova importação</Button>{(selectedImport.pendingCount ?? 0)+(selectedImport.reviewCount ?? 0)>0?<Button variant="secondary" onClick={()=>setStage("review")}>Revisar pendentes</Button>:null}</div>
          </div></section> : null}

          {stage !== "conclusion" ? <section className="import-selection" aria-label={stage==="review"?"Seleção para revisão":"Seleção para confirmação"}>
              <label className="flex min-w-0 items-center gap-3 text-sm font-medium">
                <Checkbox
                  checked={selection.allSelected ? true : selection.someSelected ? "indeterminate" : false}
                  onCheckedChange={(checked) => stage==="review" ? setPreparationIds(checked === true ? selection.applicableIds : []) : setSelectedCandidateIds(checked === true ? selection.applicableIds : [])}
                  disabled={!selection.total}
                  aria-label={stage==="review"?"Selecionar candidatas para preparar nesta importação":"Selecionar todas as questões revisadas para importar"}
                />
                <span className="min-w-0">{stage==="review"?"Para preparar nesta importação":"Serão importadas nesta finalização"}</span>
              </label>
              <span className="text-sm text-muted-foreground sm:ml-auto">
                {selection.selectedCount} de {selection.total} selecionada(s)
              </span>
              {!selection.allSelected && selection.total ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => stage==="review"?setPreparationIds(selection.applicableIds):setSelectedCandidateIds(selection.applicableIds)}
                >
                  Selecionar todas
                </Button>
              ) : null}
              {selection.selectedCount ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full sm:w-auto"
                  onClick={() => stage==="review"?setPreparationIds([]):setSelectedCandidateIds([])}
                >
                  Desmarcar todas
                </Button>
              ) : null}
              {stage==="review"&&selection.selectedCount?<><Button type="button" variant="secondary" disabled={processing} onClick={()=>void saveSelected()}>Salvar revisão das selecionadas</Button><Button type="button" disabled={processing} onClick={()=>void confirmSelected(preparationIds,true)}>Confirmar/importar selecionadas</Button></>:null}
          </section> : null}

          {stage === "review" ? <><details className="import-answer-key">
            <summary className="text-sm font-medium">Relacionar gabarito separado <span className="ml-2 font-normal text-muted-foreground">Opcional</span></summary>
            <div className="import-answer-key-fields">
              <div>
                <Label htmlFor="answer-key">Cole somente se o gabarito não estava no mesmo documento</Label>
                <Textarea
                  id="answer-key"
                  rows={4}
                  className="mt-2 font-mono text-sm"
                  placeholder={"1 C\n2 D\n3 ANULADA"}
                  value={answerKeyText}
                  onChange={(event) => setAnswerKeyText(event.target.value)}
                />
              </div>
              <Button
                variant="secondary"
                onClick={() => updateImport("apply-answer-key", { text: answerKeyText })}
                disabled={processing || !answerKeyText.trim()}
              >
                Relacionar gabarito
              </Button>
            </div>
          </details>

          <div className="import-candidate-list" aria-label="Candidatas em revisão">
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
                Nenhuma questão foi detectada. Verifique o texto extraído ou use outro arquivo.
              </CardContent>
            </Card>
          ) : null}</> : null}

          {stage === "conference" ? <section className="import-conference" aria-label="Conferência anterior à gravação">
            <p className="text-sm text-muted-foreground">Confira as {selectedImport.candidates.filter((candidate)=>candidate.reviewState==="Revisada").length} questões aptas. Somente as marcadas nesta etapa entrarão no Banco; as demais continuam no staging.</p>
            {selectedImport.candidates.filter((candidate)=>candidate.reviewState==="Revisada").map((candidate)=>{
              const base=selectedImport.baseTexts.find((item)=>item.id===candidate.baseTextCandidateId);
              return <article key={candidate.id} className="import-conference-question">
                <label className="flex items-center gap-3 font-medium"><Checkbox checked={selectedCandidateIds.includes(candidate.id)} onCheckedChange={(value)=>toggleCandidate(candidate.id, value===true)} aria-label={`Importar questão ${candidate.detectedNumber||candidate.id}`}/><span>Questão {candidate.detectedNumber||candidate.id}</span></label>
                <p className="break-words text-sm text-muted-foreground">{[candidate.disciplineName,candidate.topicName,candidate.subtopic,candidate.sourceType,candidate.status,candidate.difficulty].filter(Boolean).join(" → ")}</p>
                <p className="import-conference-excerpt">{candidate.statement}</p>
                <p className="text-sm">{candidate.options.length} alternativas · gabarito {candidate.answerKey||"não identificado"} · comentário {candidate.comment?`${candidate.commentOrigin} / ${candidate.commentReviewStatus}`:"indisponível"}{base?" · texto-base compartilhado":""}</p>
                {candidate.visualReviewRequired?<p className="text-sm text-[var(--warning)]">Possui elemento visual — confira o arquivo antes da finalização.</p>:null}
                <details><summary className="cursor-pointer text-sm font-medium">Ver questão completa</summary><div className="import-complete-content">{base?<section className="import-base"><h3>{base.title || "Texto-base"}</h3><p>{base.content}</p></section>:null}<MediaGallery images={base?.images} label="Imagens do texto-base"/><p>{candidate.statement}</p><MediaGallery images={candidate.images} label="Imagens da questão"/>{candidate.options.map((option)=><div className="read-only-option" key={option.label}><strong className="answer-marker">{option.label})</strong><span>{option.content}</span></div>)}{candidate.comment?<p>Comentário: {candidate.comment}</p>:null}</div></details>
              </article>;
            })}
            <Button variant="outline" onClick={()=>setStage("review")}>Editar / voltar para revisão</Button>
          </section> : null}

          {stage !== "conclusion" && selectedImport.status !== "Cancelada" && selectedImport.status !== "Importado" ? (
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setConfirmCancel(true)} disabled={processing}>
                Cancelar esta importação
              </Button>
            </div>
          ) : null}
        </div>
      )}
      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent data-import-dialog=""><AlertDialogHeader><AlertDialogTitle>Descartar a importação pendente?</AlertDialogTitle><AlertDialogDescription>Os candidatos ainda não importados e suas revisões serão removidos. Questões já confirmadas no banco e seu histórico serão preservados.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Continuar revisando</AlertDialogCancel><AlertDialogAction onClick={() => updateImport("cancel")}>Descartar pendentes</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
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
  return (
    <aside className="import-history" aria-labelledby="import-history-title">
      <header className="import-section-heading"><h2 id="import-history-title">Importações recentes</h2></header>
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
                      {item.detectedQuestionCount} questão(ões) · {formatDate(item.importedAt)}
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              ))}
          </div>
        ) : (
          <p className="p-6 text-sm text-muted-foreground">Nenhuma importação realizada ainda.</p>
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
  const inactive = locked || ["Importada", "Descartada", "Removida"].includes(candidate.reviewState);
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
      onError("Informe um ano válido com quatro dígitos (AAAA).");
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
      if (!response.ok) throw new Error(payload.error || "Não foi possível salvar a revisão.");
      toast.success(action === "remove" ? "Candidato removido da importação." : payload.state === "Pendente" ? "Edições salvas. Resolva as pendências e salve novamente para concluir a revisão." : "Revisão salva.");
      await onSaved();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Não foi possível salvar a revisão.");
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
      toast.success(`${value} criada e vinculada a ${payload.linked ?? 0} questão(ões).`);
      onMediaChanged();
    } catch(reason) { onError(reason instanceof Error?reason.message:"Não foi possível criar e vincular."); }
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
            aria-label={`Selecionar questão ${candidate.detectedNumber || candidate.id}`}
          />
          <h3 id={`candidate-title-${candidate.id}`}><Label htmlFor={`select-candidate-${candidate.id}`}>Questão {candidate.detectedNumber || "sem número"}</Label></h3>
          <Badge variant={candidate.reviewState === "Importada" ? "default" : "secondary"}>
            {candidate.reviewState}
          </Badge>
          {candidate.answerKey === "ANULADA" ? <Badge variant="destructive">Anulada</Badge> : null}
          {candidate.comment ? <Badge variant="outline">Comentada</Badge> : null}
          {candidate.duplicateQuestionIds.length ? (
            <Badge className="tone-warning" variant="outline">
              Possível duplicata
            </Badge>
          ) : null}
          <Button type="button" variant="ghost" size="sm" className="ml-auto" aria-expanded={!collapsed} aria-controls={`editor-${candidate.id}`} onClick={()=>setCollapsed((value)=>!value)}>{collapsed ? "Abrir questão" : "Recolher"}</Button>
        </div>
        {collapsed ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{draft.statement}</p> : null}
      </header>
      <div id={`editor-${candidate.id}`} className="import-editor-content" hidden={collapsed}>
      <div className="import-candidate-body">
        {candidate.warnings.length && !inactive ? (
          <Alert>
            <AlertTriangle />
            <AlertTitle>Verifique antes de confirmar</AlertTitle>
            <AlertDescription>{candidate.warnings.join(" ")}</AlertDescription>
          </Alert>
        ) : null}

        {candidate.conflicts?.length ? <Alert variant="destructive"><AlertTriangle/><AlertTitle>CONFLITO DE METADADOS — REVISÃO NECESSÁRIA</AlertTitle><AlertDescription>{candidate.conflicts.map((item)=>`${item.field}: ${item.values.join(" × ")}`).join("; ")}</AlertDescription></Alert>:null}

        {candidate.visualReviewRequired ? <Alert><AlertTriangle/><AlertTitle>POSSUI ELEMENTO VISUAL — REVISÃO NECESSÁRIA</AlertTitle><AlertDescription>Confira a imagem, gráfico ou diagrama no arquivo original antes de efetivar a questão.</AlertDescription></Alert>:null}
        {!inactive?<MediaEditor owner="candidate" id={candidate.id} initialImages={candidate.images} onChanged={onMediaChanged}/>:<MediaGallery images={candidate.images} label="Imagens da candidata"/>}

        {candidate.missingEntities?.length ? <section className="tone-warning min-w-0 rounded-lg border p-4"><h3 className="font-medium">Entidades ainda não cadastradas</h3><p className="mt-1 text-sm">Confira o nome e a hierarquia. Após editar metadados, salve a revisão para atualizar as pendências antes de criar.</p><div className="mt-3">{candidate.missingEntities.map((entry)=><div className="entity-to-link" key={`${entry.kind}-${entry.normalized}`}><div><p className="text-xs font-semibold">{({discipline:"Disciplina",topic:"Assunto",subtopic:"Subassunto",board:"Banca",organization:"Órgão",contest:"Concurso",role:"Cargo",difficulty:"Dificuldade"} as Record<string,string>)[entry.kind] || entry.kind}</p><p className="mt-1 text-sm leading-6">{entry.value}</p></div><Button type="button" size="sm" variant="outline" aria-label={`Criar e vincular: ${entry.value}`} onClick={()=>{ setEntityToLink(entry); setLinkAll(true); }} disabled={saving || inactive || entityEdits}><Plus className="shrink-0"/>Criar e vincular</Button></div>)}</div></section>:null}

        <div>
          <Label htmlFor={`statement-${candidate.id}`}>Enunciado</Label>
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
          <section className="import-base" aria-label="Texto-base compartilhado">
            <h4>{selectedBaseText.title || "Texto-base"}</h4>
            <p className="import-base-context">Conteúdo compartilhado neste documento</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
              {selectedBaseText.content}
            </p>
            {!inactive && !selectedBaseText.confirmedBaseTextId?<MediaEditor owner="importBaseText" id={selectedBaseText.id} initialImages={selectedBaseText.images} onChanged={onMediaChanged}/>:<MediaGallery images={selectedBaseText.images} label="Imagens do texto-base"/>}
          </section>
        ) : null}

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Label>Alternativas</Label>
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
                aria-label={`Alternativa ${option.label}`}
              />
              {!inactive && draft.options.length > 2 ? (
                <Button type="button" variant="ghost" size="icon" onClick={() => removeOption(index)} aria-label={`Remover alternativa ${option.label}`}>
                  <Trash2 />
                </Button>
              ) : null}
            </div>
          ))}
        </div>

        <div>
          <Label htmlFor={`comment-${candidate.id}`}>Comentário</Label>
          <Textarea
            id={`comment-${candidate.id}`}
            rows={7}
            className="mt-2"
            placeholder="Não disponível"
            value={draft.comment || ""}
            onChange={(event) => update("comment", event.target.value || null)}
            disabled={inactive}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Opcional. A explicação será mostrada após a resposta.
          </p>
        </div>

        <div className="import-fields">
          <SelectField label="Origem do comentário">
            <Select value={draft.commentOrigin} onValueChange={(value) => update("commentOrigin", value)} disabled={inactive}>
              <SelectTrigger aria-label="Origem do comentário"><SelectValue>{draft.commentOrigin}</SelectValue></SelectTrigger>
              <SelectContent data-import-select="">
                {['Material original', 'Elaborado pelo professor', 'ChatGPT', 'Manual', 'Não informada'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label="Status do comentário">
            <Select value={draft.commentReviewStatus} onValueChange={(value) => update("commentReviewStatus", value)} disabled={inactive}>
              <SelectTrigger aria-label="Status do comentário"><SelectValue>{draft.commentReviewStatus}</SelectValue></SelectTrigger>
              <SelectContent data-import-select="">
                {['Não revisado', 'Revisado'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
        </div>

        <div className="import-fields import-fields-wide">
          <SelectField label="Gabarito">
            <Select
              value={draft.answerKey || EMPTY_VALUE}
              onValueChange={(value) => update("answerKey", value === EMPTY_VALUE ? null : value)}
              disabled={inactive}
            >
              <SelectTrigger aria-label="Gabarito"><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>Não identificado</SelectItem>
                {draft.options.map((option) => <SelectItem key={option.label} value={option.label}>{option.label}</SelectItem>)}
                <SelectItem value="ANULADA">Anulada</SelectItem>
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label="Disciplina">
            <Select
              value={draft.disciplineId ? String(draft.disciplineId) : EMPTY_VALUE}
              onValueChange={(value) => {onDirty();setDraft((current) => ({...current, disciplineId: value === EMPTY_VALUE ? null : Number(value), topicId:null, topicName:null, subtopicId:null, subtopic:null}));}}
              disabled={inactive}
            >
              <SelectTrigger aria-label="Disciplina"><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>Não classificada</SelectItem>
                {disciplines.map((discipline) => <SelectItem key={discipline.id} value={String(discipline.id)}>{discipline.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label="Texto-base">
            <Select
              value={draft.baseTextCandidateId ? String(draft.baseTextCandidateId) : EMPTY_VALUE}
              onValueChange={(value) => update("baseTextCandidateId", value === EMPTY_VALUE ? null : Number(value))}
              disabled={inactive}
            >
              <SelectTrigger aria-label="Texto-base"><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>Sem texto-base</SelectItem>
                {baseTexts.map((baseText) => <SelectItem key={baseText.id} value={String(baseText.id)}>{baseText.title || `Texto ${baseText.id}`}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <SelectField label="Origem da questão">
            <Select value={draft.sourceType} onValueChange={(value) => update("sourceType", value)} disabled={inactive}>
              <SelectTrigger aria-label="Origem da questão"><SelectValue>{draft.sourceType}</SelectValue></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value="Oficial">Oficial</SelectItem>
                <SelectItem value="Material externo">Material externo</SelectItem>
                <SelectItem value="Manual">Manual</SelectItem>
                <SelectItem value="Gerada por IA">Gerada por IA</SelectItem>
              </SelectContent>
            </Select>
          </SelectField>
        </div>

        <div className="import-fields">
          <SelectField label="Confiança da classificação">
            <Select
              value={draft.classificationConfidence}
              onValueChange={(value) => update("classificationConfidence", value)}
              disabled={inactive}
            >
              <SelectTrigger aria-label="Confiança da classificação"><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                {['Alta', 'Média', 'Baixa'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
              </SelectContent>
            </Select>
          </SelectField>
          <div className="rounded-xl border bg-muted/25 p-3 text-sm">
            <p className="font-medium">
              {draft.classificationMethod === "Automática"
                ? "Classificação automática por regras"
                : draft.classificationMethod}
            </p>
            <p className="mt-1 text-muted-foreground">
              {draft.classificationReviewRequired
                ? "Revisão da classificação necessária. Ao salvar, a sugestão será confirmada manualmente."
                : draft.classificationMethod === "Automática"
                  ? "Sugestão automática com confiança alta. Ao salvar, ela será confirmada manualmente."
                  : "Classificação já confirmada."}
            </p>
          </div>
        </div>

        <SelectField label="Status da questão"><Select value={draft.status || "Ativa"} onValueChange={(value)=>update("status",value)} disabled={inactive}><SelectTrigger aria-label="Status da questão"><SelectValue>{draft.status}</SelectValue></SelectTrigger><SelectContent data-import-select="">{['Ativa','Anulada','Desatualizada','Sem gabarito','Em revisão'].map((value)=><SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></SelectField>
        <details className="import-metadata">
          <summary className="cursor-pointer text-sm font-medium">Metadados e identificação</summary>
          <p className="mt-3 text-xs text-muted-foreground">Estrutura: {candidate.confidence}% de confiança · {candidate.classificationMethod} · Classificação: {candidate.classificationConfidence}</p>
          <div className="import-fields import-fields-wide mt-4">
            <InputField label="Número" value={draft.detectedNumber || ""} onChange={(value) => update("detectedNumber", value)} disabled={inactive} />
            <InputField label="Banca" value={draft.board || ""} onChange={(value) => update("board", value)} disabled={inactive} />
            <InputField label="Órgão" value={draft.organization || ""} onChange={(value) => update("organization", value)} disabled={inactive} />
            <div><Label htmlFor={`import-year-${candidate.id}`}>Ano</Label><Input id={`import-year-${candidate.id}`} inputMode="numeric" maxLength={4} placeholder="AAAA" className="mt-2 bg-background" value={yearText} onChange={(event)=>{onDirty();setYearText(event.target.value);}} disabled={inactive} /></div>
            <InputField label="Concurso / prova" value={draft.contest || ""} onChange={(value) => update("contest", value)} disabled={inactive} />
            <InputField label="Dificuldade" value={draft.difficulty || ""} onChange={(value) => update("difficulty", value)} disabled={inactive} />
            <InputField label="Cargo" value={draft.role || ""} onChange={(value) => update("role", value)} disabled={inactive} />
            <InputField label="Assunto" value={draft.topicName || ""} onChange={(value) => {onDirty();setDraft((current)=>({...current,topicName:value,topicId:null,subtopicId:null,subtopic:null}));}} disabled={inactive} />
            <InputField label="Subassunto" value={draft.subtopic || ""} onChange={(value) => {onDirty();setDraft((current)=>({...current,subtopic:value,subtopicId:null}));}} disabled={inactive} />
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.transcriptionCorrected}
              onCheckedChange={(value) => update("transcriptionCorrected", Boolean(value))}
              disabled={inactive}
            />
            Correção de transcrição/OCR realizada
          </label>
        </details>

        {candidate.duplicateQuestionIds.length && !inactive ? (
          <div className="import-duplicate tone-warning">
            <Label>Decisão sobre duplicata</Label>
            <Select
              value={draft.duplicateDecision || EMPTY_VALUE}
              onValueChange={(value) => update("duplicateDecision", value === EMPTY_VALUE ? null : value)}
            >
              <SelectTrigger className="mt-2 max-w-md bg-background" aria-label="Decisão sobre duplicata"><SelectValue /></SelectTrigger>
              <SelectContent data-import-select="">
                <SelectItem value={EMPTY_VALUE}>Escolha antes de confirmar</SelectItem>
                <SelectItem value="manter">Manter ambas</SelectItem>
                <SelectItem value="descartar">Descartar a nova</SelectItem>
                <SelectItem value="substituir">Substituir a existente</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-2 text-xs text-muted-foreground">Questão(ões) semelhante(s) no banco: {candidate.duplicateQuestionIds.join(", ")}. Nenhuma será apagada automaticamente.</p>
          </div>
        ) : null}

        {!inactive ? (
          <div className="flex flex-wrap justify-end gap-2 border-t pt-5">
            <Button type="button" variant="ghost" onClick={() => save("remove")} disabled={saving}>
              <Trash2 /> Remover candidato
            </Button>
            <Button type="button" onClick={() => save()} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}
              {saving ? "Salvando..." : "Salvar revisão"}
            </Button>
          </div>
        ) : null}
      </div>
      </div>
      <AlertDialog open={Boolean(entityToLink)} onOpenChange={(open) => !open && setEntityToLink(null)}>
        <AlertDialogContent data-import-dialog="" className="min-w-0"><AlertDialogHeader><AlertDialogTitle>Criar e vincular entidade?</AlertDialogTitle><AlertDialogDescription className="break-words">{entityToLink?.value}. O cadastro será vinculado à questão atual. Assuntos e subassuntos respeitam a mesma entidade superior.</AlertDialogDescription></AlertDialogHeader>
          <label className="flex items-start gap-3 text-sm"><Checkbox checked={linkAll} onCheckedChange={(checked) => setLinkAll(checked === true)} /><span>Vincular também aos candidatos equivalentes desta importação</span></label>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => { if (entityToLink) void createAndLink(entityToLink.kind, entityToLink.value, linkAll); }}>Criar e vincular</AlertDialogAction></AlertDialogFooter>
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
