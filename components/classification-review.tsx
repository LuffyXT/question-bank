"use client";

import "./classification-review.css";

import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Plus, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { getMeta, invalidateMeta } from "@/lib/client-meta";
import type { Discipline } from "@/lib/types";
import { PageHeading } from "@/components/page-heading";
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
          throw new Error(questionPayload.error || "Não foi possível carregar a revisão.");
        }
        if (!active) return;
        setQuestions(questionPayload.questions ?? []);
        setDisciplines(metaPayload.disciplines ?? []);
        setSelected([]);
      })
      .catch((reason) => active && setError(reason.message || "Não foi possível carregar a revisão."))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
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
      if (!response.ok) throw new Error(payload.error || "Não foi possível atualizar.");
      setQuestions(payload.questions ?? []);
      setSelected([]);
      toast.success(success.replace("{n}", String(payload.updated ?? selected.length)));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar.");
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
      if (!response.ok) throw new Error(payload.error || "Não foi possível criar a disciplina.");
      if (payload.discipline) {
        setDisciplines((current) => [...current, payload.discipline!].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
        setDisciplineId(String(payload.discipline.id));
      }
      setNewDiscipline("");
      invalidateMeta();
      toast.success("Disciplina criada.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar a disciplina.");
    } finally {
      setWorking(false);
    }
  }

  function toggle(id: number, checked: boolean) {
    setSelected((current) => checked ? [...new Set([...current, id])] : current.filter((value) => value !== id));
  }

  if (loading) return <p role="status" className="classification-loading">Carregando fila de classificação…</p>;

  return (
    <div data-classification-review="">
      <PageHeading
        title="Revisar classificações"
        description="Confira a classificação registrada e salve os ajustes necessários ao acervo."
        actions={<Button variant="outline" disabled={working} onClick={() => patch({ action: "reclassify-automatic" }, "{n} questão(ões) automática(s) reclassificada(s).")}>{working ? <Loader2 className="animate-spin" /> : <RefreshCw />} Reclassificar questões automáticas</Button>}
      />
      {error ? <Alert variant="destructive" className="classification-error" id="classification-error"><AlertTriangle /><AlertTitle>Ação não concluída</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      {working ? <p role="status" className="classification-working">Aguardando confirmação do servidor…</p> : null}
      <p className="classification-reclassify-note">Reclassificar questões automáticas atua em todas as questões com esse método, inclusive fora desta fila.</p>
      <section className="classification-bulk" aria-labelledby="classification-bulk-title">
        <header className="classification-section-heading"><h2 id="classification-bulk-title">Revisão da seleção</h2><p>{selected.length} questão(ões) selecionada(s). Confirmar sugestões usa os valores registrados; aplicar em lote usa os campos abaixo.</p></header>
              <div className="classification-fields">
                <Field label="Disciplina" htmlFor="classification-batch-discipline">
                  <Select value={disciplineId} onValueChange={setDisciplineId}><SelectTrigger id="classification-batch-discipline"><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent data-classification-select="">{disciplines.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select>
                </Field>
                <Field label="Assunto" htmlFor="classification-batch-topic"><Input id="classification-batch-topic" value={topicName} onChange={(event) => setTopicName(event.target.value)} /></Field>
                <Field label="Subassunto" htmlFor="classification-batch-subtopic"><Input id="classification-batch-subtopic" value={subtopic} onChange={(event) => setSubtopic(event.target.value)} /></Field>
                <Field label="Confiança" htmlFor="classification-batch-confidence"><Select value={confidence} onValueChange={setConfidence}><SelectTrigger id="classification-batch-confidence"><SelectValue /></SelectTrigger><SelectContent data-classification-select="">{['Alta', 'Média', 'Baixa'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button disabled={working || !selected.length} onClick={() => patch({ action: "confirm", ids: selected }, "Sugestões confirmadas manualmente.")}><Check /> Confirmar sugestões ({selected.length})</Button>
                <Button variant="secondary" disabled={working || !selected.length || !disciplineId} onClick={() => patch({ action: "batch-apply", ids: selected, disciplineId: Number(disciplineId), topicName, subtopic, classificationConfidence: confidence }, "Classificação aplicada ao lote.")}><Save /> Aplicar classificação em lote</Button>
              </div>
      </section>
      <details className="classification-catalog">
        <summary>Disciplinas disponíveis e novo cadastro</summary>
        <p>Adicionar uma disciplina disponibiliza o cadastro nos controles desta tela. As questões só mudam ao confirmar ou salvar a classificação.</p>
            <form onSubmit={createDiscipline} className="space-y-3">
              <Label htmlFor="new-discipline">Nova disciplina</Label>
              <Input id="new-discipline" value={newDiscipline} onChange={(event) => setNewDiscipline(event.target.value)} placeholder="Nome da disciplina" />
              <Button type="submit" variant="outline" disabled={working || newDiscipline.trim().length < 2}><Plus /> Adicionar disciplina</Button>
            </form>
            <ul className="classification-disciplines" aria-label="Disciplinas disponíveis">{disciplines.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
      </details>
      <section className="classification-queue" aria-labelledby="classification-queue-title">
        <header className="classification-section-heading"><h2 id="classification-queue-title">Fila de revisão</h2>
          {!error ? <p>{questions.length} registro(s) recebido(s). A fila apresenta até 500 pendências, das alterações mais recentes às mais antigas.</p> : null}
        </header>
          {questions.map((question) => <QuestionClassification key={question.id} question={question} disciplines={disciplines} selected={selected.includes(question.id)} disabled={working} onSelect={(checked) => toggle(question.id, checked)} onSave={(values) => patch({ action: "update-one", ids: [question.id], ...values }, `Questão ${question.id} classificada.`)} />)}
        {!questions.length && !error ? <div className="classification-empty"><p>Nenhuma classificação pendente nesta fila</p><p>Não há registros para revisar na resposta recebida.</p></div> : null}
      </section>
    </div>
  );
}

function QuestionClassification({ question, disciplines, selected, disabled, onSelect, onSave }: { question: ReviewQuestion; disciplines: Discipline[]; selected: boolean; disabled: boolean; onSelect: (checked: boolean) => void; onSave: (values: Record<string, unknown>) => void }) {
  const [disciplineId, setDisciplineId] = useState(String(question.disciplineId));
  const [topicName, setTopicName] = useState(question.topicName || "");
  const [subtopic, setSubtopic] = useState(question.subtopic || "");
  const [confidence, setConfidence] = useState(question.classificationConfidence);
  return (
    <article className="classification-question" aria-labelledby={`classification-title-${question.id}`}>
      <header className="classification-question-heading">
        <Checkbox id={`classification-select-${question.id}`} checked={selected} onCheckedChange={(value) => onSelect(value === true)} aria-label={`Selecionar questão ${question.id}`} />
        <h3 id={`classification-title-${question.id}`}><Label htmlFor={`classification-select-${question.id}`}>Questão {question.id}</Label></h3>
        <span className="classification-review-state" data-pending={question.classificationReviewRequired}>{question.classificationReviewRequired ? "Classificação pendente de revisão" : "Sem revisão de classificação pendente"}</span>
      </header>
      <dl className="classification-context">
        <div><dt>Origem</dt><dd>{question.sourceType || "Não informada"}</dd></div>
        <div><dt>Método registrado</dt><dd>{question.classificationMethod === "Automática" ? "Classificação automática por regras" : question.classificationMethod || "Não informado"}</dd></div>
        <div><dt>Confiança registrada</dt><dd>{question.classificationConfidence || "Não informada"}</dd></div>
        <div><dt>Revisão do comentário</dt><dd>{question.commentReviewStatus || "Não informada"}</dd></div>
      </dl>
      <p className="classification-recorded"><strong>Classificação registrada:</strong> {question.disciplineName || "Disciplina não informada"} · {question.topicName || "Assunto não informado"} · {question.subtopic || "Subassunto não informado"}</p>
      <p className="classification-excerpt">{question.statement}</p>
      <details className="classification-statement"><summary>Ler enunciado completo</summary><p>{question.statement}</p><a href={`/questoes/${question.id}/editar`} className="classification-editor-link control-focus">Abrir questão no editor</a><p className="classification-navigation-note">Consulte texto-base, alternativas e imagens no editor. Alterações locais desta tela não são salvas ao navegar.</p></details>
      <section className="classification-adjustment" aria-label={`Ajustar classificação da questão ${question.id}`}>
        <h4>Ajustar classificação</h4>
        {disciplineId !== String(question.disciplineId) || topicName !== (question.topicName || "") || subtopic !== (question.subtopic || "") || confidence !== question.classificationConfidence ? <p className="classification-draft" role="status">Edição local ainda não salva. Salvar classificação aplica os campos abaixo a esta questão.</p> : null}
        <div className="classification-fields">
          <Field label="Disciplina" htmlFor={`classification-${question.id}-discipline`}><Select value={disciplineId} onValueChange={setDisciplineId}><SelectTrigger id={`classification-${question.id}-discipline`}><SelectValue /></SelectTrigger><SelectContent data-classification-select="">{disciplines.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Assunto" htmlFor={`classification-${question.id}-topic`}><Input id={`classification-${question.id}-topic`} value={topicName} onChange={(event) => setTopicName(event.target.value)} /></Field>
          <Field label="Subassunto" htmlFor={`classification-${question.id}-subtopic`}><Input id={`classification-${question.id}-subtopic`} value={subtopic} onChange={(event) => setSubtopic(event.target.value)} /></Field>
          <Field label="Confiança" htmlFor={`classification-${question.id}-confidence`}><Select value={confidence} onValueChange={setConfidence}><SelectTrigger id={`classification-${question.id}-confidence`}><SelectValue /></SelectTrigger><SelectContent data-classification-select="">{['Alta', 'Média', 'Baixa'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></Field>
        </div>
        <div className="flex justify-end"><Button size="sm" variant="outline" disabled={disabled} onClick={() => onSave({ disciplineId: Number(disciplineId), topicName, subtopic, classificationConfidence: confidence })}><Save /> Salvar classificação</Button></div>
      </section>
    </article>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div><Label htmlFor={htmlFor} className="mb-2">{label}</Label>{children}</div>;
}
