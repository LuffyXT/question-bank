"use client";

import "./classification-review.css";

import { FormEvent, useEffect, useState } from "react";
import { CLASSIFICATION_CONFIDENCES } from "@/lib/canonical-values";
import { AlertTriangle, Check, Loader2, Plus, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { getMeta, invalidateMeta } from "@/lib/client-meta";
import type { Discipline } from "@/lib/types";
import { PageHeading } from "@/components/shell/page-heading";
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type ReviewQuestion = {
  id: number;
  statement: string;
  disciplineId: number;
  disciplineName: string;
  topicName?: string | null;
  subtopic?: string | null;
  classificationMethod: string;
  classificationConfidence: string;
  classificationReviewRequired: boolean;
  commentReviewStatus: string;
  sourceType: string;
};

type Payload = { error?: string; questions?: ReviewQuestion[]; disciplines?: Discipline[]; updated?: number };

export function ClassificationReview() {
  const { t, locale } = useI18n();
  const K = t.classify;
  const [questions, setQuestions] = useState<ReviewQuestion[]>([]);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [disciplineId, setDisciplineId] = useState("");
  const [topicName, setTopicName] = useState("");
  const [subtopic, setSubtopic] = useState("");
  const [confidence, setConfidence] = useState("Alta");
  const [newDiscipline, setNewDiscipline] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/classifications", { cache: "no-store" }),
      getMeta(),
    ])
      .then(async ([questionResponse, metaPayload]) => {
        const questionPayload = await questionResponse.json() as Payload;
        if (!questionResponse.ok) {
          throw new Error(questionPayload.error || K.loadFailed);
        }
        if (!active) return;
        setQuestions(questionPayload.questions ?? []);
        setDisciplines(metaPayload.disciplines ?? []);
        setSelected([]);
      })
      .catch((reason) => active && setError(reason.message || K.loadFailed))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, []);

  async function patch(body: Record<string, unknown>, success: string) {
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/classifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || K.updateFailed);
      setQuestions(payload.questions ?? []);
      setSelected([]);
      toast.success(success.replace("{n}", String(payload.updated ?? selected.length)));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : K.updateFailed);
    } finally {
      setWorking(false);
    }
  }

  async function createDiscipline(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/meta", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newDiscipline }),
      });
      const payload = await response.json() as { error?: string; discipline?: Discipline };
      if (!response.ok) throw new Error(payload.error || K.createFailed);
      if (payload.discipline) {
        setDisciplines((current) => [...current, payload.discipline!].sort((a, b) => a.name.localeCompare(b.name, locale)));
        setDisciplineId(String(payload.discipline.id));
      }
      setNewDiscipline("");
      invalidateMeta();
      toast.success(K.created);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : K.createFailed);
    } finally {
      setWorking(false);
    }
  }

  function toggle(id: number, checked: boolean) {
    setSelected((current) => checked ? [...new Set([...current, id])] : current.filter((value) => value !== id));
  }

  if (loading) return <p role="status" className="classification-loading">{K.loading}</p>;

  return (
    <div data-classification-review="">
      <PageHeading
        title={K.title}
        description={K.description}
        actions={<Button variant="outline" disabled={working} onClick={() => patch({ action: "reclassify-automatic" }, K.reclassified)}>{working ? <Loader2 className="animate-spin" /> : <RefreshCw />} {K.reclassify}</Button>}
      />
      {error ? <Alert variant="destructive" className="classification-error" id="classification-error"><AlertTriangle /><AlertTitle>{K.actionFailed}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      {working ? <p role="status" className="classification-working">{K.waiting}</p> : null}
      <p className="classification-reclassify-note">{K.reclassifyNote}</p>
      <section className="classification-bulk" aria-labelledby="classification-bulk-title">
        <header className="classification-section-heading"><h2 id="classification-bulk-title">{K.bulk}</h2><p>{K.bulkHint(selected.length)}</p></header>
              <div className="classification-fields">
                <Field label={K.subject} htmlFor="classification-batch-discipline">
                  <Select value={disciplineId} onValueChange={setDisciplineId}><SelectTrigger id="classification-batch-discipline"><SelectValue placeholder={K.select} /></SelectTrigger><SelectContent data-classification-select="">{disciplines.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select>
                </Field>
                <Field label={K.topic} htmlFor="classification-batch-topic"><Input id="classification-batch-topic" value={topicName} onChange={(event) => setTopicName(event.target.value)} /></Field>
                <Field label={K.subtopic} htmlFor="classification-batch-subtopic"><Input id="classification-batch-subtopic" value={subtopic} onChange={(event) => setSubtopic(event.target.value)} /></Field>
                <Field label={K.confidence} htmlFor="classification-batch-confidence"><Select value={confidence} onValueChange={setConfidence}><SelectTrigger id="classification-batch-confidence"><SelectValue /></SelectTrigger><SelectContent data-classification-select="">{CLASSIFICATION_CONFIDENCES.map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "level", item)}</SelectItem>)}</SelectContent></Select></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button disabled={working || !selected.length} onClick={() => patch({ action: "confirm", ids: selected }, K.confirmed)}><Check /> {K.confirm(selected.length)}</Button>
                <Button variant="secondary" disabled={working || !selected.length || !disciplineId} onClick={() => patch({ action: "batch-apply", ids: selected, disciplineId: Number(disciplineId), topicName, subtopic, classificationConfidence: confidence }, K.applied)}><Save /> {K.apply}</Button>
              </div>
      </section>
      <details className="classification-catalog">
        <summary>{K.catalog}</summary>
        <p>{K.catalogHint}</p>
            <form onSubmit={createDiscipline} className="space-y-3">
              <Label htmlFor="new-discipline">{K.newSubject}</Label>
              <Input id="new-discipline" value={newDiscipline} onChange={(event) => setNewDiscipline(event.target.value)} placeholder={K.newSubjectPlaceholder} />
              <Button type="submit" variant="outline" disabled={working || newDiscipline.trim().length < 2}><Plus /> {K.addSubject}</Button>
            </form>
            <ul className="classification-disciplines" aria-label={K.availableSubjects}>{disciplines.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
      </details>
      <section className="classification-queue" aria-labelledby="classification-queue-title">
        <header className="classification-section-heading"><h2 id="classification-queue-title">{K.queue}</h2>
          {!error ? <p>{K.queueHint(questions.length)}</p> : null}
        </header>
          {questions.map((question) => <QuestionClassification key={question.id} question={question} disciplines={disciplines} selected={selected.includes(question.id)} disabled={working} onSelect={(checked) => toggle(question.id, checked)} onSave={(values) => patch({ action: "update-one", ids: [question.id], ...values }, K.classified(question.id))} />)}
        {!questions.length && !error ? <div className="classification-empty"><p>{K.emptyTitle}</p><p>{K.emptyHint}</p></div> : null}
      </section>
    </div>
  );
}

function QuestionClassification({ question, disciplines, selected, disabled, onSelect, onSave }: { question: ReviewQuestion; disciplines: Discipline[]; selected: boolean; disabled: boolean; onSelect: (checked: boolean) => void; onSave: (values: Record<string, unknown>) => void }) {
  const [disciplineId, setDisciplineId] = useState(String(question.disciplineId));
  const [topicName, setTopicName] = useState(question.topicName || "");
  const [subtopic, setSubtopic] = useState(question.subtopic || "");
  const [confidence, setConfidence] = useState(question.classificationConfidence);
  const { t } = useI18n();
  const K = t.classify;
  return (
    <article className="classification-question" aria-labelledby={`classification-title-${question.id}`}>
      <header className="classification-question-heading">
        <Checkbox id={`classification-select-${question.id}`} checked={selected} onCheckedChange={(value) => onSelect(value === true)} aria-label={K.selectQuestion(question.id)} />
        <h3 id={`classification-title-${question.id}`}><Label htmlFor={`classification-select-${question.id}`}>{K.question(question.id)}</Label></h3>
        <span className="classification-review-state" data-pending={question.classificationReviewRequired}>{question.classificationReviewRequired ? K.pending : K.notPending}</span>
      </header>
      <dl className="classification-context">
        <div><dt>{K.source}</dt><dd>{question.sourceType ? enumLabel(t, "sourceType", question.sourceType) : K.notProvidedFemale}</dd></div>
        <div><dt>{K.method}</dt><dd>{question.classificationMethod === "Automática" ? K.automaticRules : question.classificationMethod ? enumLabel(t, "classificationMethod", question.classificationMethod) : K.notProvided}</dd></div>
        <div><dt>{K.recordedConfidence}</dt><dd>{question.classificationConfidence ? enumLabel(t, "level", question.classificationConfidence) : K.notProvidedFemale}</dd></div>
        <div><dt>{K.commentReview}</dt><dd>{question.commentReviewStatus ? enumLabel(t, "commentReviewStatus", question.commentReviewStatus) : K.notProvidedFemale}</dd></div>
      </dl>
      <p className="classification-recorded"><strong>{K.recorded}</strong> {question.disciplineName || K.unknownSubject} · {topicLabel(t, question.topicName || "Assunto não informado")} · {question.subtopic || K.unknownSubtopic}</p>
      <p className="classification-excerpt">{question.statement}</p>
      <details className="classification-statement"><summary>{K.readFull}</summary><p>{question.statement}</p><a href={`/questions/${question.id}/edit`} className="classification-editor-link control-focus">{K.openEditor}</a><p className="classification-navigation-note">{K.editorNote}</p></details>
      <section className="classification-adjustment" aria-label={K.adjustLabel(question.id)}>
        <h4>{K.adjust}</h4>
        {disciplineId !== String(question.disciplineId) || topicName !== (question.topicName || "") || subtopic !== (question.subtopic || "") || confidence !== question.classificationConfidence ? <p className="classification-draft" role="status">{K.draft}</p> : null}
        <div className="classification-fields">
          <Field label={K.subject} htmlFor={`classification-${question.id}-discipline`}><Select value={disciplineId} onValueChange={setDisciplineId}><SelectTrigger id={`classification-${question.id}-discipline`}><SelectValue /></SelectTrigger><SelectContent data-classification-select="">{disciplines.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label={K.topic} htmlFor={`classification-${question.id}-topic`}><Input id={`classification-${question.id}-topic`} value={topicName} onChange={(event) => setTopicName(event.target.value)} /></Field>
          <Field label={K.subtopic} htmlFor={`classification-${question.id}-subtopic`}><Input id={`classification-${question.id}-subtopic`} value={subtopic} onChange={(event) => setSubtopic(event.target.value)} /></Field>
          <Field label={K.confidence} htmlFor={`classification-${question.id}-confidence`}><Select value={confidence} onValueChange={setConfidence}><SelectTrigger id={`classification-${question.id}-confidence`}><SelectValue /></SelectTrigger><SelectContent data-classification-select="">{CLASSIFICATION_CONFIDENCES.map((item) => <SelectItem key={item} value={item}>{enumLabel(t, "level", item)}</SelectItem>)}</SelectContent></Select></Field>
        </div>
        <div className="flex justify-end"><Button size="sm" variant="outline" disabled={disabled} onClick={() => onSave({ disciplineId: Number(disciplineId), topicName, subtopic, classificationConfidence: confidence })}><Save /> {K.save}</Button></div>
      </section>
    </article>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div><Label htmlFor={htmlFor} className="mb-2">{label}</Label>{children}</div>;
}
