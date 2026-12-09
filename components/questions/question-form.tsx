"use client";
/* eslint-disable @next/next/no-location-assign-relative-destination -- a full page load after saving shows the Bank with fresh server data */

import "./question-form.css";

import { removeQuestionOption } from "@/lib/question-options";
import { CLASSIFICATION_CONFIDENCES } from "@/lib/canonical-values";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Plus, Save, Trash2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { getMeta, invalidateMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/shell/page-heading";
import { MediaEditor, uploadPendingImages, type PendingImage } from "@/components/shared/media-editor";
import { QuestionDeleteDialog } from "@/components/shared/question-delete-dialog";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { enumLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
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
  const { t } = useI18n();
  const Q = t.form;
  const C = t.catalog;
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
  // Saved state of the question being edited: the basis for the warning about changing an answer key that already has attempts.
  const [original,setOriginal]=useState<{answerKey:string|null;attemptCount:number}|null>(null);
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
      .catch((reason) => setError(reason.message || Q.prepareFailed))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [editId]);

  const availableLabels = useMemo(() => form.options.map((option) => option.label), [form.options]);
  const topics = useMemo(() => meta?.topics.filter((topic)=>topic.disciplineId===Number(form.disciplineId)&&(topic.active!==false||String(topic.id)===form.topicId)) ?? [], [meta,form.disciplineId,form.topicId]);
  const subtopics = useMemo(() => meta?.subtopics.filter((entry)=>entry.parentId===Number(form.topicId)&&(entry.active!==false||String(entry.id)===form.subtopicId)) ?? [], [meta,form.topicId,form.subtopicId]);
  const selectable=(items:Array<{id:number;name:string;active?:boolean}>,value:string)=>items.filter((entry)=>entry.active!==false||String(entry.id)===value);
  const baseTextOptions = useMemo(() => baseTexts.map((item) => ({ ...item, name: item.title || `Texto ${item.id}` })), [baseTexts]);
  const answerKeyChanged = !!original && original.attemptCount > 0 && effectiveKey(form.status, form.answerKey) !== original.answerKey;

  function unlinkBaseText() {
    setForm((current)=>({...current,baseTextId:"",baseTextTitle:"",baseTextContent:""}));
  }

  async function questionDeleted() {
    setDeleting(null);
    invalidateMeta();
    window.dispatchEvent(new Event("bank-meta-changed"));
    window.location.assign("/bank");
  }

  function openCreate(kind:NonNullable<typeof creating>) {
    if(kind==="topic"&&!form.disciplineId){toast.error(Q.pickSubjectFirst);return;}
    if(kind==="subtopic"&&!form.topicId){toast.error(Q.pickTopicFirst);return;}
    setEntityName("");setEntityError("");setCreating(kind);
  }

  async function createEntity(){
    if(!creating||entityBusy)return;
    setEntityBusy(true);setEntityError("");
    try{
      const parentId=creating==="topic"?Number(form.disciplineId):creating==="subtopic"?Number(form.topicId):undefined;
      const response=await fetch("/api/settings/entities",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind:creating,name:entityName,parentId})});
      const payload=await response.json() as {entity?:{id:number;name:string};error?:string};
      if(!response.ok||!payload.entity)throw new Error(payload.error||Q.createEntityFailed);
      invalidateMeta();const catalog=await getMeta(true);
      setMeta(catalog);setDisciplines(catalog.disciplines);
      const {id,name}=payload.entity;
      const fields={discipline:{disciplineId:String(id),topicId:"",topicName:"",subtopicId:"",subtopic:""},topic:{topicId:String(id),topicName:name,subtopicId:"",subtopic:""},subtopic:{subtopicId:String(id),subtopic:name},board:{boardId:String(id),board:name},organization:{organizationId:String(id),organization:name},contest:{contestId:String(id),contest:name},role:{roleId:String(id),role:name}};
      setForm((current)=>({...current,...fields[creating]}));
      window.dispatchEvent(new Event("bank-meta-changed"));
      toast.success(Q.created(name));setCreating(null);
    }catch(reason){setEntityError(reason instanceof Error?reason.message:Q.createFailed);}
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
      if (!response.ok) throw new Error(payload.error || Q.saveFailed);
      const questionId=Number(payload.question?.id);
      if(!questionId)throw new Error(Q.idMissing);
      setSavedId(questionId);
      const baseId=Number(payload.question?.baseTextId||0);
      if(baseId && String(baseId)!==form.baseTextId)setForm((current)=>({...current,baseTextId:String(baseId)}));
      try{
        if(pendingQuestionImages.length){await uploadPendingImages("question",questionId,pendingQuestionImages,(uploaded)=>setPendingQuestionImages((current)=>current.filter((item)=>item!==uploaded)),t);}
        if(pendingBaseImages.length){
          if(!baseId)throw new Error(Q.passageNeedsContent);
          await uploadPendingImages("baseText",baseId,pendingBaseImages,(uploaded)=>setPendingBaseImages((current)=>current.filter((item)=>item!==uploaded)),t);
        }
      }catch(reason){throw new Error(Q.savedImageError(reason instanceof Error?reason.message:Q.imageFailed));}
      const recalculated=Number(payload.recalculatedAttempts||0);
      toast.success(editId ? (recalculated ? Q.updatedRegraded(recalculated) : Q.updated) : Q.added);
      invalidateMeta();
      window.location.assign("/bank");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : Q.saveFailed);
    } finally {
      savingGate.current = false;
      setSaving(false);
    }
  }

  if (loading) {
    return <p role="status" className="qf-loading">{Q.preparing}</p>;
  }

  return (
    <form data-question-form="" aria-busy={saving} aria-describedby={error ? "qf-save-error" : undefined} onSubmit={submit}>
      <PageHeading
        title={editId ? Q.editTitle : Q.newTitle}
        description={Q.description}
        actions={
          <>
            {editId ? <Button type="button" variant="outline" className="qf-delete" disabled={saving} onClick={()=>setDeleting(editId)}><Trash2 /> {Q.deleteQuestion}</Button> : null}
            <Button type="submit" disabled={saving}>
              <Save /> {saving ? Q.saving : editId ? Q.saveChanges : Q.saveQuestion}
            </Button>
          </>
        }
      />

      {error ? (
        <Alert id="qf-save-error" variant="destructive" className="qf-error">
          <AlertTriangle />
          <AlertTitle>{Q.errorTitle}</AlertTitle>
          <AlertDescription>{error} {Q.errorKept}</AlertDescription>
        </Alert>
      ) : null}

      <div className="qf-metadata">
      <section className="qf-section" aria-labelledby="qf-origin-title">
        <header className="qf-section-heading"><h2 id="qf-origin-title">{Q.origin}</h2></header>
        <div className="qf-field-grid">
              <Field label={Q.sourceType} htmlFor="source-type">
                <Select value={form.sourceType} onValueChange={(value) => update("sourceType", value)}>
                  <SelectTrigger id="source-type" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Oficial', 'Material externo', 'Manual', 'Gerada por IA'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "sourceType", item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {form.sourceType === "Oficial" ? (
                <Alert className="qf-full">
                  <AlertTriangle />
                  <AlertTitle>{Q.officialTitle}</AlertTitle>
                  <AlertDescription>{Q.officialHint}</AlertDescription>
                </Alert>
              ) : null}
              <EntitySelect label={C.board} noun={C.boardNoun} id="board" value={form.boardId} items={selectable(meta?.boards||[],form.boardId)} onChange={(value)=>selectManaged("boardId","board",value,meta?.boards||[])} onCreate={()=>openCreate("board")}/>
              <EntitySelect label={C.organization} noun={C.organizationNoun} id="organization" value={form.organizationId} items={selectable(meta?.organizations||[],form.organizationId)} onChange={(value)=>selectManaged("organizationId","organization",value,meta?.organizations||[])} onCreate={()=>openCreate("organization")}/>
              <EntitySelect label={C.contest} noun={C.contestNoun} id="contest" value={form.contestId} items={selectable(meta?.contests||[],form.contestId)} onChange={(value)=>selectManaged("contestId","contest",value,meta?.contests||[])} onCreate={()=>openCreate("contest")}/>
              <EntitySelect label={C.role} noun={C.roleNoun} id="role" value={form.roleId} items={selectable(meta?.roles||[],form.roleId)} onChange={(value)=>selectManaged("roleId","role",value,meta?.roles||[])} onCreate={()=>openCreate("role")}/>
              <div className="qf-year-fields">
                <Field label={Q.year} htmlFor="year"><Input id="year" aria-describedby="qf-year-help" inputMode="numeric" pattern="[1-9][0-9]{3}" maxLength={4} placeholder={Q.yearPlaceholder} value={form.year} onChange={(event) => update("year", event.target.value)} /><span id="qf-year-help" className="mt-1 block text-xs text-muted-foreground">{Q.yearHint}</span></Field>
                <Field label={Q.originalNumber} htmlFor="original-number"><Input id="original-number" value={form.originalNumber} onChange={(event) => update("originalNumber", event.target.value)} /></Field>
              </div>
              <Field label={Q.sourceName} htmlFor="source-name"><Input id="source-name" value={form.sourceName} onChange={(event) => update("sourceName", event.target.value)} /></Field>
</div>
      </section>
      <section className="qf-section" aria-labelledby="qf-classification-title">
        <header className="qf-section-heading"><h2 id="qf-classification-title">{Q.classification}</h2></header>
        <div className="qf-field-grid">
              <Field label={C.subject} htmlFor="discipline" required>
                <SearchableSelect id="discipline" label={C.subjectNoun} value={form.disciplineId} items={selectable(disciplines,form.disciplineId)} triggerProps={{"aria-required":"true"}} contentProps={{"data-question-form-select":""}}
                  onChange={(value) => setForm((current)=>({...current,disciplineId:value,topicId:"",topicName:"",subtopicId:"",subtopic:""}))} />
                <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={()=>openCreate("discipline")}><Plus/> {Q.createSubject}</Button>
              </Field>
              <Field label={C.topic} htmlFor="topic">
                <SearchableSelect key={`topic-${form.disciplineId}`} id="topic" label={C.topicNoun} value={form.topicId} items={topics} noneLabel={Q.notProvided} contentProps={{"data-question-form-select":""}} onChange={(value)=>selectManaged("topicId","topicName",value,topics)} />
                <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={()=>openCreate("topic")}><Plus/> {Q.createTopic}</Button>
              </Field>
              <Field label={C.subtopic} htmlFor="subtopic">
                <SearchableSelect key={`subtopic-${form.topicId}`} id="subtopic" label={C.subtopicNoun} value={form.subtopicId} items={subtopics} noneLabel={Q.notProvided} contentProps={{"data-question-form-select":""}} onChange={(value)=>selectManaged("subtopicId","subtopic",value,subtopics)} />
                <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={()=>openCreate("subtopic")}><Plus/> {Q.createSubtopic}</Button>
              </Field>
              <Field label={Q.classificationMethod} htmlFor="classification-method">
                <Select value={form.classificationMethod} onValueChange={(value) => update("classificationMethod", value)}>
                  <SelectTrigger id="classification-method" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    <SelectItem value="Automática">{Q.automaticRules}</SelectItem>
                    <SelectItem value="Confirmada manualmente">{Q.manuallyConfirmed}</SelectItem>
                    <SelectItem value="Manual">{Q.manual}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label={Q.classificationConfidence} htmlFor="classification-confidence">
                <Select value={form.classificationConfidence} onValueChange={(value) => update("classificationConfidence", value)}>
                  <SelectTrigger id="classification-confidence" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {CLASSIFICATION_CONFIDENCES.map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "level", item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <label className="qf-check-field">
                <Checkbox
                  checked={form.classificationReviewRequired}
                  onCheckedChange={(checked) => update("classificationReviewRequired", checked === true)}
                />
                <span>
                  <strong className="block font-medium">{Q.reviewPending}</strong>
                  <span className="text-muted-foreground">{Q.reviewPendingHint}</span>
                </span>
              </label>
              <Field label={Q.status} htmlFor="status">
                <Select value={form.status} onValueChange={(value) => update("status", value)}>
                  <SelectTrigger id="status" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Ativa', 'Anulada', 'Desatualizada', 'Sem gabarito', 'Em revisão'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "questionStatus", item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
</div>
      </section>
      </div>
<section className="qf-section qf-content" aria-labelledby="qf-content-title">
        <header className="qf-section-heading"><h2 id="qf-content-title">{Q.content}</h2></header>
        <div className="qf-content-fields">
              <Field label={Q.passageOptional} htmlFor="base-text">
                <SearchableSelect label={C.passageNoun} value={form.baseTextId} items={baseTextOptions} noneLabel={Q.passageNone} placeholder={Q.passagePlaceholder}
                  searchId="base-text-search" searchPlaceholder={Q.passageSearch}
                  fields={(item)=>[item.title,item.content,String(item.id),`#${item.id}`]} itemLabel={(item)=>Q.passageItem(item.title||Q.passageFallback(item.id), item.questionCount)}
                  triggerProps={{"aria-label":Q.passageLink,className:"mb-2 w-full"}} contentProps={{"data-question-form-select":""}}
                  onChange={(value)=>{const selected=baseTexts.find((item)=>String(item.id)===value);setForm((current)=>({...current,baseTextId:value,baseTextTitle:selected?.title||"",baseTextContent:selected?.content||""}));}} />
                <Input
                  id="base-title"
                  aria-label={Q.passageTitle}
                  placeholder={Q.passageTitlePlaceholder}
                  className="mb-2"
                  value={form.baseTextTitle}
                  onChange={(event) => update("baseTextTitle", event.target.value)}
                />
                <Textarea
                  id="base-text"
                  rows={7}
                  placeholder={Q.passageContentPlaceholder}
                  value={form.baseTextContent}
                  onChange={(event) => update("baseTextContent", event.target.value)}
                />
              </Field>
              <p className="qf-hint">{form.baseTextId ? Q.passageSelected : Q.passageOptionalHint}</p>
              {form.baseTextId ? <div className="qf-base-unlink"><Button type="button" variant="outline" size="sm" onClick={unlinkBaseText}><Unlink /> {Q.unlink}</Button><span className="qf-hint">{Q.unlinkHint}</span></div> : null}
              <MediaEditor owner="baseText" id={form.baseTextId?Number(form.baseTextId):null} initialImages={Number(form.baseTextId)===loadedBaseId?existingBaseImages:undefined} pending={pendingBaseImages} onPendingChange={setPendingBaseImages}/>
              <Field label={Q.statement} htmlFor="statement" required>
                <Textarea
                  id="statement"
                  rows={6}
                  required
                  placeholder={Q.statementPlaceholder}
                  value={form.statement}
                  onChange={(event) => update("statement", event.target.value)}
                />
              </Field>
              <MediaEditor owner="question" id={savedId} initialImages={editId?existingQuestionImages:undefined} pending={pendingQuestionImages} onPendingChange={setPendingQuestionImages}/>
</div>
      </section>
<section className="qf-section qf-response" aria-labelledby="qf-response-title">
        <header className="qf-section-heading"><h2 id="qf-response-title">{Q.response}</h2></header>              <div>
                <div className="qf-options-heading">
                  <p>{Q.optionsContent} <span aria-hidden="true">*</span></p>
                  <span className="qf-hint">{Q.optionsCount(form.options.length)}</span>
                </div>
                <div className="space-y-3">
                  {form.options.map((option, index) => (
                    <div key={option.label} className="qf-option">
                      <span className="qf-option-marker">
                        {option.label}
                      </span>
                      <Textarea
                        aria-label={Q.option(option.label)}
                        rows={2}
                        required
                        placeholder={Q.optionPlaceholder(option.label)}
                        value={option.content}
                        onChange={(event) => updateOption(index, event.target.value)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={Q.removeOption(option.label)}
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
                  <Plus /> {Q.addOption}
                </Button>
              </div>
<div className="qf-field-grid qf-response-meta">
              <Field label={Q.answerKey} htmlFor="answer-key">
                <Select
                  value={form.answerKey || "none"}
                  onValueChange={(value) => update("answerKey", value === "none" ? "" : value)}
                >
                  <SelectTrigger id="answer-key" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent data-question-form-select="">
                    <SelectItem value="none">{Q.notIdentified}</SelectItem>
                    {availableLabels.map((label) => (
                      <SelectItem key={label} value={label}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {answerKeyChanged ? (
                <Alert className="qf-full qf-answer-warning">
                  <AlertTriangle />
                  <AlertTitle>{Q.keyChangedTitle}</AlertTitle>
                  <AlertDescription>{Q.keyChangedBody(original!.attemptCount)}</AlertDescription>
                </Alert>
              ) : null}
              <Field label={C.difficulty} htmlFor="difficulty">
                <SearchableSelect id="difficulty" label={C.difficultyNoun} value={form.difficultyId} items={meta?.difficulties||[]} noneLabel={Q.notProvidedFemale} contentProps={{"data-question-form-select":""}} onChange={(value) => selectManaged("difficultyId","difficulty",value,meta?.difficulties||[])} />
              </Field>
</div>
      </section>
<section className="qf-section qf-comment" aria-labelledby="qf-comment-title">
        <header className="qf-section-heading"><h2 id="qf-comment-title">{Q.commentSection}</h2></header>
        <div className="qf-field-grid">
              <Field label={Q.commentOptional} htmlFor="comment" className="qf-full">
                <Textarea
                  id="comment"
                  rows={6}
                  placeholder={Q.commentPlaceholder}
                  value={form.comment}
                  onChange={(event) => update("comment", event.target.value)}
                />
              </Field>
              <Field label={Q.commentOrigin} htmlFor="comment-origin">
                <Select value={form.commentOrigin} onValueChange={(value) => update("commentOrigin", value)}>
                  <SelectTrigger id="comment-origin" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Material original', 'Elaborado pelo professor', 'ChatGPT', 'Manual', 'Não informada'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "commentOrigin", item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label={Q.commentStatus} htmlFor="comment-review-status">
                <Select value={form.commentReviewStatus} onValueChange={(value) => update("commentReviewStatus", value)}>
                  <SelectTrigger id="comment-review-status" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent data-question-form-select="">
                    {['Não revisado', 'Revisado'].map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "commentReviewStatus", item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <label className="qf-check-field">
                <Checkbox
                  checked={form.transcriptionCorrected}
                  onCheckedChange={(checked) => update("transcriptionCorrected", checked === true)}
                />
                <span>
                  <strong className="block font-medium">{Q.transcription}</strong>
                  <span className="text-muted-foreground">{Q.transcriptionHint}</span>
                </span>
              </label>
              <Field label={Q.notes} htmlFor="notes"><Textarea id="notes" rows={4} value={form.notes} onChange={(event) => update("notes", event.target.value)} /></Field>
</div>
      </section>
      <div className="qf-save-bar">
        <Button type="submit" size="lg" disabled={saving}>
          <Save /> {saving ? Q.saving : editId ? Q.saveChanges : Q.saveQuestion}
        </Button>
      </div>
      {editId ? <QuestionDeleteDialog questionId={deleting} onClose={()=>setDeleting(null)} onDeleted={questionDeleted} /> : null}
      <AlertDialog open={!!creating} onOpenChange={(open)=>{if(!open&&!entityBusy)setCreating(null);}}>
        <AlertDialogContent data-question-form-dialog="" className="min-w-0 max-w-lg"><AlertDialogHeader><AlertDialogTitle>{Q.createTitle(creating==="topic"?C.topic:creating==="subtopic"?C.subtopic:creating==="board"?C.board:creating==="organization"?C.organization:creating==="contest"?C.contest:creating==="role"?C.role:C.subject)}</AlertDialogTitle><AlertDialogDescription>{creating==="topic"?Q.inSubject(disciplines.find((entry)=>String(entry.id)===form.disciplineId)?.name||Q.noSubject):creating==="subtopic"?`${disciplines.find((entry)=>String(entry.id)===form.disciplineId)?.name||""} → ${topics.find((entry)=>String(entry.id)===form.topicId)?.name||""}`:Q.newEntryHint}</AlertDialogDescription></AlertDialogHeader>
          <Label htmlFor="new-entity-name">{Q.name}</Label><Input id="new-entity-name" value={entityName} onChange={(event)=>setEntityName(event.target.value)} onKeyDown={(event)=>{if(event.key==="Enter"){event.preventDefault();void createEntity();}}}/>
          {entityError?<p role="alert" className="text-sm text-destructive">{entityError}</p>:null}
          <AlertDialogFooter><AlertDialogCancel disabled={entityBusy}>{Q.cancel}</AlertDialogCancel><Button type="button" disabled={entityBusy||entityName.trim().length<2} onClick={()=>void createEntity()}>{entityBusy?Q.creating:Q.createAndSelect}</Button></AlertDialogFooter>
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
  const { t } = useI18n();
  return (
    <div className={`qf-field ${className}`}>
      <Label htmlFor={htmlFor} className="mb-2">
        {label}{required ? <><span aria-hidden="true" className="qf-required">*</span><span className="sr-only">{t.form.required}</span></> : null}
      </Label>
      {children}
    </div>
  );
}

function EntitySelect({label,noun,id,value,items,onChange,onCreate}:{label:string;noun:string;id:string;value:string;items:Array<{id:number;name:string}>;onChange:(value:string)=>void;onCreate:()=>void}) {
  const { t } = useI18n();
  const create = t.form.createLabel(noun);
  return <Field label={label} htmlFor={id}><div className="qf-entity-controls"><SearchableSelect id={id} label={noun} value={value} items={items} noneLabel={t.form.notProvided} contentProps={{"data-question-form-select":""}} onChange={onChange} /><Button type="button" size="sm" variant="ghost" className="qf-entity-create" aria-label={create} title={create} onClick={onCreate}><Plus/><span className="sr-only">{create}</span></Button></div></Field>;
}

/** Answer key that grades attempts (same rule as the server): an annulled question has none. */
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
