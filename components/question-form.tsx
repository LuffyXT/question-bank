"use client";
/* eslint-disable @next/next/no-location-assign-relative-destination -- preserve the v24 direct navigation after save */

import "./question-form.css";

import { removeQuestionOption } from "@/lib/question-options";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Plus, Save, Trash2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { getMeta, invalidateMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/page-heading";
import { MediaEditor, uploadPendingImages, type PendingImage } from "@/components/media-editor";
import { QuestionDeleteDialog } from "@/components/question-delete-dialog";
import { filterBySearch } from "@/lib/settings-search";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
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
import type { Discipline, MediaAsset, MetaCatalog, Question, QuestionOption } from "@/lib/types";

type FormState = {
  statement: string;
  baseTextTitle: string;
  baseTextContent: string;
  baseTextId: string;
  disciplineId: string;
  topicName: string;
  topicId: string;
  subtopic: string;
  subtopicId: string;
  classificationMethod: string;
  classificationConfidence: string;
  classificationReviewRequired: boolean;
  answerKey: string;
  comment: string;
  commentOrigin: string;
  commentReviewStatus: string;
  difficulty: string;
  difficultyId: string;
  board: string;
  boardId: string;
  organization: string;
  organizationId: string;
  contest: string;
  contestId: string;
  role: string;
  roleId: string;
  year: string;
  originalNumber: string;
  sourceType: string;
  sourceName: string;
  notes: string;
  status: string;
  transcriptionCorrected: boolean;
  options: QuestionOption[];
};

const emptyForm: FormState = {
  statement: "",
  baseTextTitle: "",
  baseTextContent: "",
  baseTextId: "",
  disciplineId: "",
  topicName: "",
  topicId: "",
  subtopic: "",
  subtopicId: "",
  classificationMethod: "Manual",
  classificationConfidence: "Alta",
  classificationReviewRequired: false,
  answerKey: "",
  comment: "",
  commentOrigin: "Não informada",
  commentReviewStatus: "Não revisado",
  difficulty: "Média",
  difficultyId: "",
  board: "",
  boardId: "",
  organization: "",
  organizationId: "",
  contest: "",
  contestId: "",
  role: "",
  roleId: "",
  year: "",
  originalNumber: "",
  sourceType: "Manual",
  sourceName: "",
  notes: "",
  status: "Ativa",
  transcriptionCorrected: false,
  options: ["A", "B", "C", "D"].map((label, position) => ({
    label,
    content: "",
    position,
  })),
};

export function QuestionForm({ editId }: { editId?: number }) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [meta, setMeta] = useState<MetaCatalog | null>(null);
  const [baseTexts, setBaseTexts] = useState<Array<{id:number;title:string|null;content:string;questionCount:number}>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingGate = useRef(false);
  const [savedId, setSavedId] = useState<number | null>(editId??null);
  const [pendingQuestionImages, setPendingQuestionImages] = useState<PendingImage[]>([]);
  const [pendingBaseImages, setPendingBaseImages] = useState<PendingImage[]>([]);
  const [existingQuestionImages, setExistingQuestionImages] = useState<MediaAsset[]>([]);
  const [existingBaseImages, setExistingBaseImages] = useState<MediaAsset[]>([]);
  const [loadedBaseId, setLoadedBaseId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [creating,setCreating]=useState<"discipline"|"topic"|"subtopic"|"board"|"organization"|"contest"|"role"|null>(null);
  const [entityName,setEntityName]=useState("");
  const [entityBusy,setEntityBusy]=useState(false);
  const [entityError,setEntityError]=useState("");
  // Estado salvo da questão em edição: base do aviso de troca de gabarito com tentativas registradas.
  const [original,setOriginal]=useState<{answerKey:string|null;attemptCount:number}|null>(null);
  const [baseSearch,setBaseSearch]=useState("");
  const [deleting,setDeleting]=useState<number|null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMeta(true),
      fetch("/api/base-texts", { cache:"no-store" }).then((response)=>response.json() as Promise<{baseTexts:Array<{id:number;title:string|null;content:string;questionCount:number}>;error?:string}>),
      editId
        ? fetch(`/api/questions/${editId}`, { cache: "no-store" }).then((response) =>
            response.json() as Promise<{question?:Question;error?:string}>,
          )
        : Promise.resolve(null as {question?:Question;error?:string}|null),
    ])
      .then(([meta, baseTextPayload, questionPayload]) => {
        if (!active) return;
        setDisciplines(meta.disciplines);
        setMeta(meta);
        if(baseTextPayload.error) throw new Error(baseTextPayload.error);
        setBaseTexts(baseTextPayload.baseTexts || []);
        if (questionPayload?.error) throw new Error(questionPayload.error);
        if (questionPayload?.question) {
          setForm(fromQuestion(questionPayload.question));
          setOriginal({answerKey:effectiveKey(questionPayload.question.status,questionPayload.question.answerKey),attemptCount:Number(questionPayload.question.attemptCount??0)});
          setExistingQuestionImages(questionPayload.question.images??[]);
          setExistingBaseImages(questionPayload.question.baseTextImages??[]);
          setLoadedBaseId(questionPayload.question.baseTextId??null);
        } else if (meta.disciplines.find((entry)=>entry.active!==false)) {
          const medium = meta.difficulties?.find((item: {name:string})=>item.name==="Média");
          setForm((current) => ({
            ...current,
            disciplineId: String(meta.disciplines.find((entry)=>entry.active!==false)!.id),
            difficultyId: medium ? String(medium.id) : "",
          }));
        }
      })
      .catch((reason) => setError(reason.message || "Não foi possível preparar o formulário."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [editId]);

  const availableLabels = useMemo(() => form.options.map((option) => option.label), [form.options]);
  const topics = useMemo(() => meta?.topics.filter((topic)=>topic.disciplineId===Number(form.disciplineId)&&(topic.active!==false||String(topic.id)===form.topicId)) ?? [], [meta,form.disciplineId,form.topicId]);
  const subtopics = useMemo(() => meta?.subtopics.filter((entry)=>entry.parentId===Number(form.topicId)&&(entry.active!==false||String(entry.id)===form.subtopicId)) ?? [], [meta,form.topicId,form.subtopicId]);
  const selectable=(items:Array<{id:number;name:string;active?:boolean}>,value:string)=>items.filter((entry)=>entry.active!==false||String(entry.id)===value);
  // Busca local (sem acentos/maiúsculas) por título, conteúdo ou ID; o texto vinculado continua sempre na lista.
  const baseOptions = useMemo(() => {
    const found = filterBySearch(baseTexts, baseSearch, (item) => [item.title, item.content, String(item.id), `#${item.id}`]);
    const current = baseTexts.find((item) => String(item.id) === form.baseTextId);
    return current && !found.includes(current) ? [current, ...found] : found;
  }, [baseTexts, baseSearch, form.baseTextId]);
  const answerKeyChanged = !!original && original.attemptCount > 0 && effectiveKey(form.status, form.answerKey) !== original.answerKey;

  function unlinkBaseText() {
    setForm((current)=>({...current,baseTextId:"",baseTextTitle:"",baseTextContent:""}));
    setBaseSearch("");
  }

  async function questionDeleted() {
    setDeleting(null);
    invalidateMeta();
    window.dispatchEvent(new Event("bank-meta-changed"));
    window.location.assign("/banco");
  }

  function openCreate(kind:NonNullable<typeof creating>) {
    if(kind==="topic"&&!form.disciplineId){toast.error("Selecione primeiro uma Disciplina.");return;}
    if(kind==="subtopic"&&!form.topicId){toast.error("Selecione primeiro um Assunto.");return;}
    setEntityName("");setEntityError("");setCreating(kind);
  }

  async function createEntity(){
    if(!creating||entityBusy)return;
    setEntityBusy(true);setEntityError("");
    try{
      const parentId=creating==="topic"?Number(form.disciplineId):creating==="subtopic"?Number(form.topicId):undefined;
      const response=await fetch("/api/settings/entities",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind:creating,name:entityName,parentId})});
      const payload=await response.json() as {entity?:{id:number;name:string};error?:string};
      if(!response.ok||!payload.entity)throw new Error(payload.error||"Não foi possível criar a entidade.");
      invalidateMeta();const catalog=await getMeta(true);
      setMeta(catalog);setDisciplines(catalog.disciplines);
      const {id,name}=payload.entity;
      const fields={discipline:{disciplineId:String(id),topicId:"",topicName:"",subtopicId:"",subtopic:""},topic:{topicId:String(id),topicName:name,subtopicId:"",subtopic:""},subtopic:{subtopicId:String(id),subtopic:name},board:{boardId:String(id),board:name},organization:{organizationId:String(id),organization:name},contest:{contestId:String(id),contest:name},role:{roleId:String(id),role:name}};
      setForm((current)=>({...current,...fields[creating]}));
      window.dispatchEvent(new Event("bank-meta-changed"));
      toast.success(`${name} criado(a) e selecionado(a).`);setCreating(null);
    }catch(reason){setEntityError(reason instanceof Error?reason.message:"Não foi possível criar.");}
    finally{setEntityBusy(false);}
  }

  function selectManaged(idKey: keyof FormState, nameKey: keyof FormState, value: string, items: Array<{id:number;name:string}>) {
    const item=items.find((entry)=>String(entry.id)===value);
    setForm((current)=>({...current,[idKey]:value==="none"?"":value,[nameKey]:item?.name||"",...(idKey==="topicId"?{subtopicId:"",subtopic:""}:{})} as FormState));
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateOption(index: number, content: string) {
    setForm((current) => ({
      ...current,
      options: current.options.map((option, optionIndex) =>
        optionIndex === index ? { ...option, content } : option,
      ),
    }));
  }

  function addOption() {
    const label = String.fromCharCode(65 + form.options.length);
    setForm((current) => ({
      ...current,
      options: [
        ...current.options,
        { label, content: "", position: current.options.length },
      ],
    }));
  }

  function removeOption(index: number) {
    setForm((current) => {
      const next = removeQuestionOption(current.options, index, current.answerKey);
      return { ...current, ...next, answerKey: next.answerKey || "" };
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (savingGate.current) return;
    savingGate.current = true;
    setError("");
    setSaving(true);
    try {
      const requestBody = { ...form, disciplineId: Number(form.disciplineId) };
      let response = await fetch(savedId ? `/api/questions/${savedId}` : "/api/questions", {
        method: savedId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      let payload = await response.json() as {error?:string;message?:string;confirmationRequired?:boolean;question?:Question;recalculatedAttempts?:number};
      if (response.status === 409 && payload.confirmationRequired && window.confirm(payload.message)) {
        response = await fetch(`/api/questions/${savedId}`, { method:"PATCH", headers:{"content-type":"application/json"}, body:JSON.stringify({...requestBody,transcriptionCorrectionConfirmed:true}) });
        payload = await response.json() as {error?:string;message?:string;confirmationRequired?:boolean;question?:Question;recalculatedAttempts?:number};
      }
      if (!response.ok) throw new Error(payload.error || "Não foi possível salvar.");
      const questionId=Number(payload.question?.id);
      if(!questionId)throw new Error("A questão foi gravada, mas o identificador não foi confirmado. Reabra o Banco antes de tentar novamente.");
      setSavedId(questionId);
      const baseId=Number(payload.question?.baseTextId||0);
      if(baseId && String(baseId)!==form.baseTextId)setForm((current)=>({...current,baseTextId:String(baseId)}));
      try{
        if(pendingQuestionImages.length){await uploadPendingImages("question",questionId,pendingQuestionImages,(uploaded)=>setPendingQuestionImages((current)=>current.filter((item)=>item!==uploaded)));}
        if(pendingBaseImages.length){
          if(!baseId)throw new Error("O texto-base precisa ter conteúdo antes de receber imagens.");
          await uploadPendingImages("baseText",baseId,pendingBaseImages,(uploaded)=>setPendingBaseImages((current)=>current.filter((item)=>item!==uploaded)));
        }
      }catch(reason){throw new Error(`Questão salva. ${reason instanceof Error?reason.message:"Falha ao anexar imagem."} As imagens pendentes permanecem no formulário para nova tentativa.`);}
      const recalculated=Number(payload.recalculatedAttempts||0);
      toast.success(editId ? (recalculated ? `Questão atualizada; ${recalculated} tentativa(s) recalculada(s) com o novo gabarito.` : "Questão atualizada.") : "Questão adicionada ao banco.");
      invalidateMeta();
      window.location.assign("/banco");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
    } finally {
      savingGate.current = false;
      setSaving(false);
    }
  }

  if (loading) {
    return <p role="status" className="qf-loading">Preparando formulário…</p>;
  }

  return (
    <form data-question-form="" aria-busy={saving} aria-describedby={error ? "qf-save-error" : undefined} onSubmit={submit}>
      <PageHeading
        title={editId ? "Editar questão" : "Nova questão"}
        description="Campos com * são obrigatórios. Preserve o conteúdo original e confira a classificação antes de salvar."
        actions={
          <>
            {editId ? <Button type="button" variant="outline" className="qf-delete" disabled={saving} onClick={()=>setDeleting(editId)}><Trash2 /> Excluir questão</Button> : null}
            <Button type="submit" disabled={saving}>
              <Save /> {saving ? "Salvando..." : editId ? "Salvar alterações" : "Salvar questão"}
            </Button>
          </>
        }
      />

      {error ? (
        <Alert id="qf-save-error" variant="destructive" className="qf-error">
          <AlertTriangle />
          <AlertTitle>Não foi possível concluir a operação</AlertTitle>
          <AlertDescription>{error} Os dados continuam no formulário.</AlertDescription>
        </Alert>
      ) : null}

      <div className="qf-metadata">
      <section className="qf-section" aria-labelledby="qf-origin-title">
        <header className="qf-section-heading"><h2 id="qf-origin-title">Identificação e origem</h2></header>
        <div className="qf-field-grid">
              <Field label="Tipo de origem" htmlFor="source-type">
                <Select value={form.sourceType} onValueChange={(value) => update("sourceType", value)}>
                  <SelectTrigger id="source-type" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Oficial', 'Material externo', 'Manual', 'Gerada por IA'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {form.sourceType === "Oficial" ? (
                <Alert className="qf-full">
                  <AlertTriangle />
                  <AlertTitle>Questão oficial</AlertTitle>
                  <AlertDescription>Preserve a redação original. Marque abaixo qualquer correção de transcrição.</AlertDescription>
                </Alert>
              ) : null}
              <EntitySelect label="Banca" id="board" value={form.boardId} items={selectable(meta?.boards||[],form.boardId)} onChange={(value)=>selectManaged("boardId","board",value,meta?.boards||[])} onCreate={()=>openCreate("board")}/>
              <EntitySelect label="Órgão" id="organization" value={form.organizationId} items={selectable(meta?.organizations||[],form.organizationId)} onChange={(value)=>selectManaged("organizationId","organization",value,meta?.organizations||[])} onCreate={()=>openCreate("organization")}/>
              <EntitySelect label="Concurso" id="contest" value={form.contestId} items={selectable(meta?.contests||[],form.contestId)} onChange={(value)=>selectManaged("contestId","contest",value,meta?.contests||[])} onCreate={()=>openCreate("contest")}/>
              <EntitySelect label="Cargo" id="role" value={form.roleId} items={selectable(meta?.roles||[],form.roleId)} onChange={(value)=>selectManaged("roleId","role",value,meta?.roles||[])} onCreate={()=>openCreate("role")}/>
              <div className="qf-year-fields">
                <Field label="Ano" htmlFor="year"><Input id="year" aria-describedby="qf-year-help" inputMode="numeric" pattern="[1-9][0-9]{3}" maxLength={4} placeholder="AAAA" value={form.year} onChange={(event) => update("year", event.target.value)} /><span id="qf-year-help" className="mt-1 block text-xs text-muted-foreground">Digite um ano novo; ele aparecerá nos filtros ao salvar a questão.</span></Field>
                <Field label="Nº original" htmlFor="original-number"><Input id="original-number" value={form.originalNumber} onChange={(event) => update("originalNumber", event.target.value)} /></Field>
              </div>
              <Field label="Fonte / arquivo" htmlFor="source-name"><Input id="source-name" value={form.sourceName} onChange={(event) => update("sourceName", event.target.value)} /></Field>
</div>
      </section>
      <section className="qf-section" aria-labelledby="qf-classification-title">
        <header className="qf-section-heading"><h2 id="qf-classification-title">Classificação</h2></header>
        <div className="qf-field-grid">
              <Field label="Disciplina" htmlFor="discipline" required>
                <Select value={form.disciplineId} onValueChange={(value) => setForm((current)=>({...current,disciplineId:value,topicId:"",topicName:"",subtopicId:"",subtopic:""}))}>
                  <SelectTrigger id="discipline" aria-required="true" className="w-full"><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {selectable(disciplines,form.disciplineId).map((discipline) => (
                      <SelectItem key={discipline.id} value={String(discipline.id)}>{discipline.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={()=>openCreate("discipline")}><Plus/> Criar disciplina</Button>
              </Field>
              <Field label="Assunto" htmlFor="topic">
                <Select value={form.topicId || "none"} onValueChange={(value)=>selectManaged("topicId","topicName",value,topics)}><SelectTrigger id="topic" className="w-full"><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent data-question-form-select=""><SelectItem value="none">Não informado</SelectItem>{topics.map((item)=><SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select>
                <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={()=>openCreate("topic")}><Plus/> Criar assunto</Button>
              </Field>
              <Field label="Subassunto" htmlFor="subtopic">
                <Select value={form.subtopicId || "none"} onValueChange={(value)=>selectManaged("subtopicId","subtopic",value,subtopics)}><SelectTrigger id="subtopic" className="w-full"><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent data-question-form-select=""><SelectItem value="none">Não informado</SelectItem>{subtopics.map((item)=><SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select>
                <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={()=>openCreate("subtopic")}><Plus/> Criar subassunto</Button>
              </Field>
              <Field label="Método da classificação" htmlFor="classification-method">
                <Select value={form.classificationMethod} onValueChange={(value) => update("classificationMethod", value)}>
                  <SelectTrigger id="classification-method" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    <SelectItem value="Automática">Classificação automática por regras</SelectItem>
                    <SelectItem value="Confirmada manualmente">Confirmada manualmente</SelectItem>
                    <SelectItem value="Manual">Manual</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Confiança da classificação" htmlFor="classification-confidence">
                <Select value={form.classificationConfidence} onValueChange={(value) => update("classificationConfidence", value)}>
                  <SelectTrigger id="classification-confidence" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Alta', 'Média', 'Baixa'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <label className="qf-check-field">
                <Checkbox
                  checked={form.classificationReviewRequired}
                  onCheckedChange={(checked) => update("classificationReviewRequired", checked === true)}
                />
                <span>
                  <strong className="block font-medium">Classificação pendente de revisão</strong>
                  <span className="text-muted-foreground">Este status é independente da revisão do comentário.</span>
                </span>
              </label>
              <Field label="Status" htmlFor="status">
                <Select value={form.status} onValueChange={(value) => update("status", value)}>
                  <SelectTrigger id="status" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Ativa', 'Anulada', 'Desatualizada', 'Sem gabarito', 'Em revisão'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
</div>
      </section>
      </div>
<section className="qf-section qf-content" aria-labelledby="qf-content-title">
        <header className="qf-section-heading"><h2 id="qf-content-title">Conteúdo da questão</h2></header>
        <div className="qf-content-fields">
              <Field label="Texto-base (opcional)" htmlFor="base-text">
                {baseTexts.length ? <Input id="base-text-search" type="search" aria-label="Buscar texto-base por título, conteúdo ou ID" placeholder="Buscar texto-base existente (título, conteúdo ou #ID)" className="mb-2" value={baseSearch} onChange={(event)=>setBaseSearch(event.target.value)} /> : null}
                {baseSearch.trim() ? <p className="qf-hint mb-2" role="status">{baseOptions.length ? `${baseOptions.length} texto(s)-base na lista abaixo.` : "Nenhum texto-base encontrado para esta busca."}</p> : null}
                <Select value={form.baseTextId||"none"} onValueChange={(value)=>{const selected=baseTexts.find((item)=>String(item.id)===value);setForm((current)=>({...current,baseTextId:value==="none"?"":value,baseTextTitle:selected?.title||"",baseTextContent:selected?.content||""}));}}><SelectTrigger aria-label="Vínculo do texto-base" className="mb-2 w-full"><SelectValue placeholder="Novo texto-base ou existente"/></SelectTrigger><SelectContent data-question-form-select=""><SelectItem value="none">Criar novo / sem vínculo</SelectItem>{baseOptions.map((item)=><SelectItem key={item.id} value={String(item.id)}>{item.title||`Texto ${item.id}`} · {item.questionCount} questão(ões)</SelectItem>)}</SelectContent></Select>
                <Input
                  id="base-title"
                  aria-label="Título do texto-base"
                  placeholder="Título, por exemplo: Texto 1"
                  className="mb-2"
                  value={form.baseTextTitle}
                  onChange={(event) => update("baseTextTitle", event.target.value)}
                />
                <Textarea
                  id="base-text"
                  rows={7}
                  placeholder="Cole aqui o texto compartilhado por uma ou mais questões."
                  value={form.baseTextContent}
                  onChange={(event) => update("baseTextContent", event.target.value)}
                />
              </Field>
              <p className="qf-hint">{form.baseTextId ? "Texto-base existente selecionado. Para editar o texto compartilhado para todas as questões, use Configurações." : "O texto-base é opcional. Deixe o conteúdo vazio se a questão não utilizar um texto compartilhado."}</p>
              {form.baseTextId ? <div className="qf-base-unlink"><Button type="button" variant="outline" size="sm" onClick={unlinkBaseText}><Unlink /> Desvincular texto-base</Button><span className="qf-hint">A questão fica sem texto-base ao salvar; o texto continua disponível para as outras questões e em Configurações.</span></div> : null}
              <MediaEditor owner="baseText" id={form.baseTextId?Number(form.baseTextId):null} initialImages={Number(form.baseTextId)===loadedBaseId?existingBaseImages:undefined} pending={pendingBaseImages} onPendingChange={setPendingBaseImages}/>
              <Field label="Enunciado" htmlFor="statement" required>
                <Textarea
                  id="statement"
                  rows={6}
                  required
                  placeholder="Digite o enunciado exatamente como ele deve aparecer."
                  value={form.statement}
                  onChange={(event) => update("statement", event.target.value)}
                />
              </Field>
              <MediaEditor owner="question" id={savedId} initialImages={editId?existingQuestionImages:undefined} pending={pendingQuestionImages} onPendingChange={setPendingQuestionImages}/>
</div>
      </section>
<section className="qf-section qf-response" aria-labelledby="qf-response-title">
        <header className="qf-section-heading"><h2 id="qf-response-title">Alternativas e gabarito</h2></header>              <div>
                <div className="qf-options-heading">
                  <p>Conteúdo de cada alternativa <span aria-hidden="true">*</span></p>
                  <span className="qf-hint">{form.options.length} alternativas · mínimo 2, máximo 26</span>
                </div>
                <div className="space-y-3">
                  {form.options.map((option, index) => (
                    <div key={option.label} className="qf-option">
                      <span className="qf-option-marker">
                        {option.label}
                      </span>
                      <Textarea
                        aria-label={`Alternativa ${option.label}`}
                        rows={2}
                        required
                        placeholder={`Conteúdo da alternativa ${option.label}`}
                        value={option.content}
                        onChange={(event) => updateOption(index, event.target.value)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Excluir alternativa ${option.label}`}
                        disabled={form.options.length <= 2}
                        onClick={() => removeOption(index)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3"
                  onClick={addOption}
                  disabled={form.options.length >= 26}
                >
                  <Plus /> Adicionar alternativa
                </Button>
              </div>
<div className="qf-field-grid qf-response-meta">
              <Field label="Gabarito" htmlFor="answer-key">
                <Select
                  value={form.answerKey || "none"}
                  onValueChange={(value) => update("answerKey", value === "none" ? "" : value)}
                >
                  <SelectTrigger id="answer-key" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent data-question-form-select="">
                    <SelectItem value="none">Não identificado</SelectItem>
                    {availableLabels.map((label) => (
                      <SelectItem key={label} value={label}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {answerKeyChanged ? (
                <Alert className="qf-full qf-answer-warning">
                  <AlertTriangle />
                  <AlertTitle>Gabarito alterado em questão com histórico</AlertTitle>
                  <AlertDescription>Esta questão tem {original!.attemptCount} tentativa(s) registrada(s). Ao salvar, o acerto/erro dessas tentativas e o resultado dos simulados finalizados serão recalculados com o novo gabarito. Nenhuma tentativa será apagada.</AlertDescription>
                </Alert>
              ) : null}
              <Field label="Dificuldade" htmlFor="difficulty">
                <Select value={form.difficultyId || "none"} onValueChange={(value) => selectManaged("difficultyId","difficulty",value,meta?.difficulties||[])}>
                  <SelectTrigger id="difficulty" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    <SelectItem value="none">Não informada</SelectItem>
                    {(meta?.difficulties||[]).map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
</div>
      </section>
<section className="qf-section qf-comment" aria-labelledby="qf-comment-title">
        <header className="qf-section-heading"><h2 id="qf-comment-title">Comentário e revisão</h2></header>
        <div className="qf-field-grid">
              <Field label="Comentário da questão (opcional)" htmlFor="comment" className="qf-full">
                <Textarea
                  id="comment"
                  rows={6}
                  placeholder="Cole ou escreva a resolução comentada. O campo fica separado do enunciado."
                  value={form.comment}
                  onChange={(event) => update("comment", event.target.value)}
                />
              </Field>
              <Field label="Origem do comentário" htmlFor="comment-origin">
                <Select value={form.commentOrigin} onValueChange={(value) => update("commentOrigin", value)}>
                  <SelectTrigger id="comment-origin" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Material original', 'Elaborado pelo professor', 'ChatGPT', 'Manual', 'Não informada'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Status do comentário" htmlFor="comment-review-status">
                <Select value={form.commentReviewStatus} onValueChange={(value) => update("commentReviewStatus", value)}>
                  <SelectTrigger id="comment-review-status" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Não revisado', 'Revisado'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <label className="qf-check-field">
                <Checkbox
                  checked={form.transcriptionCorrected}
                  onCheckedChange={(checked) => update("transcriptionCorrected", checked === true)}
                />
                <span>
                  <strong className="block font-medium">Correção de transcrição registrada</strong>
                  <span className="text-muted-foreground">Use somente quando corrigir um erro de extração.</span>
                </span>
              </label>
              <Field label="Observações" htmlFor="notes"><Textarea id="notes" rows={4} value={form.notes} onChange={(event) => update("notes", event.target.value)} /></Field>
</div>
      </section>
      <div className="qf-save-bar">
        <Button type="submit" size="lg" disabled={saving}>
          <Save /> {saving ? "Salvando..." : editId ? "Salvar alterações" : "Salvar questão"}
        </Button>
      </div>
      {editId ? <QuestionDeleteDialog questionId={deleting} onClose={()=>setDeleting(null)} onDeleted={questionDeleted} /> : null}
      <AlertDialog open={!!creating} onOpenChange={(open)=>{if(!open&&!entityBusy)setCreating(null);}}>
        <AlertDialogContent data-question-form-dialog="" className="min-w-0 max-w-lg"><AlertDialogHeader><AlertDialogTitle>Criar {creating==="topic"?"Assunto":creating==="subtopic"?"Subassunto":creating==="board"?"Banca":creating==="organization"?"Órgão":creating==="contest"?"Concurso":creating==="role"?"Cargo":"Disciplina"}</AlertDialogTitle><AlertDialogDescription>{creating==="topic"?`Em ${disciplines.find((entry)=>String(entry.id)===form.disciplineId)?.name||"Disciplina não selecionada"}`:creating==="subtopic"?`${disciplines.find((entry)=>String(entry.id)===form.disciplineId)?.name||""} → ${topics.find((entry)=>String(entry.id)===form.topicId)?.name||""}`:"O novo cadastro ficará disponível no Banco de Questões."}</AlertDialogDescription></AlertDialogHeader>
          <Label htmlFor="new-entity-name">Nome</Label><Input id="new-entity-name" value={entityName} onChange={(event)=>setEntityName(event.target.value)} onKeyDown={(event)=>{if(event.key==="Enter"){event.preventDefault();void createEntity();}}}/>
          {entityError?<p role="alert" className="text-sm text-destructive">{entityError}</p>:null}
          <AlertDialogFooter><AlertDialogCancel disabled={entityBusy}>Cancelar</AlertDialogCancel><Button type="button" disabled={entityBusy||entityName.trim().length<2} onClick={()=>void createEntity()}>{entityBusy?"Criando...":"Criar e selecionar"}</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  required,
  className = "",
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`qf-field ${className}`}>
      <Label htmlFor={htmlFor} className="mb-2">
        {label}{required ? <><span aria-hidden="true" className="qf-required">*</span><span className="sr-only"> (obrigatório)</span></> : null}
      </Label>
      {children}
    </div>
  );
}

function EntitySelect({label,id,value,items,onChange,onCreate}:{label:string;id:string;value:string;items:Array<{id:number;name:string}>;onChange:(value:string)=>void;onCreate:()=>void}) {
  return <Field label={label} htmlFor={id}><div className="qf-entity-controls"><Select value={value||"none"} onValueChange={onChange}><SelectTrigger id={id} className="w-full"><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent data-question-form-select=""><SelectItem value="none">Não informado</SelectItem>{items.map((item)=><SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select><Button type="button" size="sm" variant="ghost" className="qf-entity-create" aria-label={`Criar ${label.toLowerCase()}`} title={`Criar ${label.toLowerCase()}`} onClick={onCreate}><Plus/><span className="sr-only">Criar {label.toLowerCase()}</span></Button></div></Field>;
}

/** Gabarito que classifica as tentativas (mesma regra do servidor): anulada não tem gabarito. */
function effectiveKey(status: string, answerKey: string | null | undefined) {
  if (status === "Anulada") return null;
  const key = answerKey?.trim().toUpperCase() || null;
  return key === "ANULADA" ? null : key;
}

function fromQuestion(question: Question): FormState {
  return {
    statement: question.statement,
    baseTextTitle: question.baseTextTitle || "",
    baseTextContent: question.baseTextContent || "",
    baseTextId: question.baseTextId ? String(question.baseTextId) : "",
    disciplineId: String(question.disciplineId),
    topicName: question.topicName || "",
    topicId: question.topicId ? String(question.topicId) : "",
    subtopic: question.subtopic || "",
    subtopicId: question.subtopicId ? String(question.subtopicId) : "",
    classificationMethod: question.classificationMethod || "Manual",
    classificationConfidence: question.classificationConfidence || "Alta",
    classificationReviewRequired: Boolean(question.classificationReviewRequired),
    answerKey: question.answerKey || "",
    comment: question.comment || "",
    commentOrigin: question.commentOrigin || "Não informada",
    commentReviewStatus: question.commentReviewStatus || "Não revisado",
    difficulty: question.difficulty,
    difficultyId: question.difficultyId ? String(question.difficultyId) : "",
    board: question.board || "",
    boardId: question.boardId ? String(question.boardId) : "",
    organization: question.organization || "",
    organizationId: question.organizationId ? String(question.organizationId) : "",
    contest: question.contest || "",
    contestId: question.contestId ? String(question.contestId) : "",
    role: question.role || "",
    roleId: question.roleId ? String(question.roleId) : "",
    year: question.year ? String(question.year) : "",
    originalNumber: question.originalNumber || "",
    sourceType: question.sourceType,
    sourceName: question.sourceName || "",
    notes: question.notes || "",
    status: question.status,
    transcriptionCorrected: Boolean(question.transcriptionCorrected),
    options: question.options?.map((option, position) => ({ ...option, position })) || emptyForm.options,
  };
}
