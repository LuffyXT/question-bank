"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import "./simulations.css";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Flag,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { MediaGallery } from "@/components/media-gallery";
import { ReadingSettings, useReadingPreferences } from "@/components/reading-settings";
import { readingCssVars } from "@/lib/reading-preferences";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { SimulationDetail, SimulationQuestion } from "@/lib/types";

function parseDate(value: string) {
  return new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`).getTime();
}

function formatClock(seconds: number) {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainder = safe % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, "0")).join(":");
}

export function SimulationRunner({ simulationId }: { simulationId: number }) {
  const readingPreferences = useReadingPreferences();
  const [simulation, setSimulation] = useState<SimulationDetail | null>(null);
  const [position, setPosition] = useState(0);
  const [selectedOption, setSelectedOption] = useState("");
  const [confidence, setConfidence] = useState("Seguro");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [now, setNow] = useState(Date.now());
  const autoFinishing = useRef(false);

  useEffect(() => {
    fetch(`/api/simulations/${simulationId}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { simulation?: SimulationDetail; error?: string };
        if (!response.ok || !payload.simulation) throw new Error(payload.error);
        setSimulation(payload.simulation);
        const initialPosition = Math.min(payload.simulation.currentPosition, Math.max(payload.simulation.questions.length - 1, 0));
        const initialQuestion = payload.simulation.questions[initialPosition];
        setPosition(initialPosition);
        setSelectedOption(initialQuestion?.selectedOption || "");
        setConfidence(initialQuestion?.selectedOption ? initialQuestion.confidence : "Seguro");
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Simulado indisponível."))
      .finally(() => setLoading(false));
  }, [simulationId]);

  const question = simulation?.questions[position] || null;
  const answerChanged = Boolean(question && selectedOption && (selectedOption !== question.selectedOption || confidence !== question.confidence));

  useEffect(() => {
    if (!simulation || simulation.status === "Finalizado" || simulation.timerMode === "Sem cronômetro") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [simulation]);

  const elapsed = simulation ? Math.max(0, Math.floor((now - parseDate(simulation.startedAt)) / 1000)) : 0;
  const remaining = simulation?.timerMode === "Tempo limite"
    ? Math.max(0, Number(simulation.timeLimitSeconds || 0) - elapsed)
    : null;

  useEffect(() => {
    if (saving || remaining !== 0 || !simulation || simulation.status === "Finalizado" || autoFinishing.current) return;
    autoFinishing.current = true;
    toast.warning("O tempo terminou. O simulado será finalizado.");
    void finishSimulation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, simulation?.status, saving]);

  const answeredCount = useMemo(
    () => simulation?.questions.filter((item) => item.answeredAt).length || 0,
    [simulation],
  );

  async function saveAnswer(blank = false) {
    if (saving || !simulation || !question || simulation.status === "Finalizado") return false;
    if (!blank && !selectedOption) {
      toast.warning("Selecione uma alternativa ou salve em branco.");
      return false;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/simulations/${simulationId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "answer",
          simulationQuestionId: question.simulationQuestionId,
          selectedOption: blank ? null : selectedOption,
          confidence: blank ? "Branco" : confidence,
          position,
        }),
      });
      const payload = (await response.json()) as { answer?: { selectedOption: string | null; confidence: string }; error?: string };
      if (!response.ok || !payload.answer) throw new Error(payload.error);
      setSimulation((current) => current ? {
        ...current,
        questions: current.questions.map((item) => item.simulationQuestionId === question.simulationQuestionId ? {
          ...item,
          selectedOption: payload.answer?.selectedOption || null,
          confidence: payload.answer?.confidence || "Branco",
          answeredAt: new Date().toISOString(),
        } : item),
      } : current);
      setSelectedOption(payload.answer.selectedOption || "");
      setConfidence(payload.answer.selectedOption ? payload.answer.confidence : "Seguro");
      toast.success(blank ? "Questão salva em branco." : "Resposta salva.");
      return true;
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível salvar a resposta.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function goTo(nextPosition: number) {
    if (!simulation || saving) return;
    if (answerChanged && !await saveAnswer()) return;
    const bounded = Math.min(Math.max(nextPosition, 0), simulation.questions.length - 1);
    const nextQuestion = simulation.questions[bounded];
    setPosition(bounded);
    setSelectedOption(nextQuestion?.selectedOption || "");
    setConfidence(nextQuestion?.selectedOption ? nextQuestion.confidence : "Seguro");
    if (simulation.status !== "Finalizado") {
      void fetch(`/api/simulations/${simulationId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "position", position: bounded }),
      }).then((response)=>{if(!response.ok) toast.warning("A posição não foi salva. Suas respostas continuam preservadas.");}).catch(()=>toast.warning("A posição não foi salva. Suas respostas continuam preservadas."));
    }
  }

  async function finishSimulation() {
    if (!simulation || saving) return;
    if (answerChanged && !await saveAnswer()) return;
    setConfirmFinish(false);
    setSaving(true);
    try {
      const response = await fetch(`/api/simulations/${simulationId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "finish" }),
      });
      const payload = (await response.json()) as { simulation?: SimulationDetail; error?: string };
      if (!response.ok || !payload.simulation) throw new Error(payload.error);
      setSimulation(payload.simulation);
      setNow(Date.now());
      toast.success("Simulado finalizado. A correção completa foi liberada.");
    } catch (reason) {
      autoFinishing.current = false;
      toast.error(reason instanceof Error ? reason.message : "Não foi possível finalizar o simulado.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status" className="sim-loading">Carregando simulado…</p>;
  if (error || !simulation || !question) return <Alert variant="destructive"><CircleAlert /><AlertTitle>Simulado indisponível</AlertTitle><AlertDescription>{error || "Nenhuma questão foi salva neste simulado."}</AlertDescription></Alert>;

  const finished = simulation.status === "Finalizado";
  return <AlertDialog open={confirmFinish} onOpenChange={setConfirmFinish}><div className="question-reading mx-auto max-w-6xl" data-simulation-runner="" data-status={simulation.status} style={readingCssVars(readingPreferences)}>
    <header className="sim-run-heading"><p>{finished ? "Resultado e correção" : "Simulado em andamento"}</p><h1 className="heading-editorial">{simulation.title || `Simulado #${simulation.id}`}</h1></header>
    <div className="sim-run-toolbar">
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm"><span className="font-medium">Questão {position + 1} de {simulation.totalQuestions}</span><span>{answeredCount} respondidas · {simulation.totalQuestions - answeredCount} sem resposta</span></div><Progress aria-label="Progresso do simulado" className="sim-progress mt-2" value={simulation.totalQuestions ? (answeredCount / simulation.totalQuestions) * 100 : 0} /></div>
      {simulation.timerMode !== "Sem cronômetro" ? <div role="timer" aria-label={finished ? "Tempo utilizado" : remaining === null ? "Tempo decorrido" : "Tempo restante"} className={`sim-clock ${!finished && remaining !== null && remaining < 300 ? "sim-clock-warning" : ""}`}><Clock3 aria-hidden="true" className="size-4" /><span className="sim-clock-label">{finished ? "Tempo utilizado" : remaining === null ? "Tempo decorrido" : "Tempo restante"}</span>{finished ? formatClock(simulation.elapsedSeconds) : formatClock(remaining === null ? elapsed : remaining)}</div> : null}
      <ReadingSettings />
      {!finished ? <AlertDialogTrigger asChild><Button variant="destructive" disabled={saving} onClick={() => setConfirmFinish(true)}><Flag /> Finalizar simulado</Button></AlertDialogTrigger> : <Button variant="outline" asChild><a href="/simulados/historico">Voltar ao histórico</a></Button>}
    </div>

    {finished ? <FinalSummary simulation={simulation} /> : null}

      <details className="sim-question-map" open><summary>Mapa de questões</summary><div><div className="sim-map-grid">{simulation.questions.map((item, index) => <button type="button" key={item.simulationQuestionId} disabled={saving} aria-label={`Ir para questão ${index+1}${item.answeredAt ? item.selectedOption ? ", respondida" : ", salva em branco" : ", não respondida"}`} aria-current={index===position ? "step" : undefined} onClick={() => goTo(index)} title={`Questão ${index+1}: ${index===position ? "atual; " : ""}${item.answeredAt ? item.selectedOption ? "respondida" : "salva em branco" : "não respondida"}`} className={`sim-map-item control-focus ${index === position ? "border-primary bg-primary text-primary-foreground" : item.answeredAt ? item.selectedOption ? "bg-secondary" : "sim-map-blank" : "bg-card hover:bg-muted"}`}>{index + 1}{item.answeredAt ? <span aria-hidden="true" className="absolute right-1 top-0.5 text-[10px]">{item.selectedOption ? "✓" : "—"}</span> : null}</button>)}</div><div className="sim-map-legend"><p><span className="mr-2 inline-block size-3 rounded-sm bg-secondary">✓</span>Respondida</p><p><span className="sim-map-blank mr-2 inline-block size-3 rounded-sm border" />Salva em branco</p><p><span className="mr-2 inline-block size-3 rounded-sm border bg-card" />Não respondida</p></div></div></details>
    <div className="sim-question-layout">
      <Card className="sim-question study-sheet"><CardHeader className="sim-question-meta"><div className="flex flex-wrap items-center gap-2"><span className="sim-source">{question.sourceType}</span><strong className="sim-taxonomy">{question.disciplineName}</strong>{question.topicName ? <span className="sim-taxonomy">{question.topicName}</span> : null}<span className="sim-exam">{[question.board, question.organization, question.contest, question.role, question.year, question.originalNumber ? `Questão ${question.originalNumber}` : null].filter(Boolean).join(" · ")}</span></div></CardHeader><CardContent className="sim-question-content space-y-6">
        {question.baseTextContent ? <section className="study-base"><h2 className="mb-3 text-sm font-semibold">{question.baseTextTitle || "Texto-base"}</h2><p className="study-prose">{question.baseTextContent}</p><MediaGallery images={question.baseTextImages} label="Imagens do texto-base"/></section> : null}
        <p className="study-prose font-medium">{question.statement}</p>
        <MediaGallery images={question.images} label="Imagens da questão" />
        <RadioGroup aria-label="Alternativas do simulado" value={selectedOption} onValueChange={setSelectedOption} disabled={finished || saving} className="gap-3">{question.options?.map((option) => {
          const correctOption = finished && question.answerKey === option.label;
          const selectedWrong = finished && question.selectedOption === option.label && !correctOption;
          return <label key={option.label} data-answer-state={correctOption ? "correct" : selectedWrong ? "incorrect" : selectedOption === option.label ? "selected" : "normal"} data-finished={finished} className={`answer-option ${correctOption ? "tone-success" : selectedWrong ? "tone-error" : selectedOption === option.label ? "border-primary bg-secondary" : "hover:bg-muted/35"}`}><RadioGroupItem value={option.label} className="mt-1 shrink-0" /><strong className="answer-marker">{option.label})</strong><span className="answer-content">{option.content}</span>{correctOption ? <span className="answer-label inline-flex items-center gap-1"><CheckCircle2 className="size-4"/>Correta</span> : selectedWrong ? <span className="answer-label inline-flex items-center gap-1"><XCircle className="size-4"/>Sua resposta</span> : null}</label>;
        })}</RadioGroup>
        {!finished ? <div className="border-t pt-5"><Label className="mb-3 block">Grau de certeza</Label><RadioGroup aria-label="Grau de certeza" disabled={saving} value={confidence} onValueChange={setConfidence} className="confidence-options">{[["Seguro","Convicção"],["Dúvida","Entre opções"],["Chute","Sem domínio"]].map(([value, detail]) => <label key={value} className={`flex gap-3 rounded-xl border p-3 ${confidence === value ? "border-primary bg-secondary" : "bg-card"}`}><RadioGroupItem value={value} className="mt-1" /><span><strong className="block">{value}</strong><span className="text-xs text-muted-foreground">{detail}</span></span></label>)}</RadioGroup></div> : <SimulationCorrection question={question} />}
      </CardContent><CardFooter className="sim-question-actions">{!finished ? <><Button variant="ghost" disabled={saving} onClick={() => saveAnswer(true)}>Salvar em branco</Button><Button disabled={saving || !selectedOption} onClick={() => saveAnswer(false)}>Salvar resposta</Button></> : <span className="text-sm text-muted-foreground">Certeza registrada: <strong>{question.confidence}</strong></span>}</CardFooter></Card>


    </div>

    <div className="sim-question-navigation"><Button variant="outline" disabled={saving || position === 0} onClick={() => goTo(position - 1)}><ArrowLeft /> Anterior</Button><Button variant="outline" disabled={saving || position >= simulation.questions.length - 1} onClick={() => goTo(position + 1)}>Próxima <ArrowRight /></Button></div>

    <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Finalizar simulado?</AlertDialogTitle><AlertDialogDescription>{answerChanged ? "A resposta atual será salva antes da finalização. " : ""}{simulation.totalQuestions - answeredCount} questão(ões) ainda não têm resposta salva. Após finalizar, as respostas não poderão ser alteradas e a correção será liberada.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Continuar respondendo</AlertDialogCancel><AlertDialogAction onClick={finishSimulation}>Finalizar e corrigir</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
  </div></AlertDialog>;
}

function FinalSummary({ simulation }: { simulation: SimulationDetail }) {
  const byDiscipline=new Map<string,{correct:number;total:number}>();
  for(const question of simulation.questions){const current=byDiscipline.get(question.disciplineName)||{correct:0,total:0};current.total++;if(question.isCorrect===true)current.correct++;byDiscipline.set(question.disciplineName,current);}
  return <section className="sim-final-summary" aria-labelledby="sim-results-title"><h2 id="sim-results-title">Resultado do simulado</h2><div className="sim-summary-strip"><Summary label="Acertos" value={simulation.correctCount} detail={`${simulation.errorCount} erros · ${simulation.blankCount} brancos`} /><Summary label="Acerto bruto" value={`${simulation.grossPercent}%`} detail={`${simulation.totalQuestions} questões`} /><Summary label="Domínio ponderado" value={`${simulation.masteryPercent}%`} detail="ponderado pela certeza" /><Summary label="Acertos seguros" value={simulation.safeCorrectCount} detail={`${simulation.doubtCorrectCount} com dúvida`} /><Summary label="Tempo total" value={formatClock(simulation.elapsedSeconds)} detail={`${simulation.guessCorrectCount} acertos por chute`} /></div><div className="sim-discipline-results"><strong>Por disciplina</strong>{[...byDiscipline].map(([name,result])=><span key={name}>{name}: <strong>{result.correct}/{result.total}</strong></span>)}</div></section>;
}

function Summary({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <div className="sim-summary-metric"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-medium">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>;
}

function SimulationCorrection({ question }: { question: SimulationQuestion }) {
  const correct = question.isCorrect === true;
  return <div className="sim-correction space-y-4"><Alert role="status" className={question.result === "BRANCO" || question.result === "SEM GABARITO" ? "tone-neutral" : question.result === "ACERTO COM DÚVIDA" || question.result === "ACERTO POR CHUTE" ? "tone-warning" : correct ? "tone-success" : "tone-error"}>{question.result === "BRANCO" || question.result === "SEM GABARITO" ? <CircleAlert /> : correct ? <CheckCircle2 /> : <XCircle />}<AlertTitle>Resultado: {question.result}</AlertTitle><AlertDescription><p>Sua resposta: <strong>{question.selectedOption || "Em branco"}</strong></p><p>Gabarito: <strong>{question.answerKey || "Não identificado"}</strong></p><p>Grau de certeza: <strong>{question.confidence}</strong></p></AlertDescription></Alert><section className="study-comment"><div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="font-bold">Comentário da questão</h2>{question.comment ? <span className="sim-source">{question.commentOrigin}</span> : null}</div>{question.comment ? <p className="study-prose">{question.comment}</p> : <p className="text-muted-foreground">Comentário não disponível.</p>}</section></div>;
}
