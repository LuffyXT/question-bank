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
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { MediaGallery } from "@/components/shared/media-gallery";
import { ReadingSettings, useReadingPreferences } from "@/components/shared/reading-settings";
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
import { StudyText } from "@/components/shared/study-text";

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
  const { t } = useI18n();
  const R = t.simRunner;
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
      .catch((reason) => setError(reason instanceof Error ? reason.message : R.unavailableError))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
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
    toast.warning(R.timeUp);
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
      toast.warning(R.pickOption);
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
      toast.success(blank ? R.savedBlank : R.saved);
      return true;
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : R.saveFailed);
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
      }).then((response)=>{if(!response.ok) toast.warning(R.positionFailed);}).catch(()=>toast.warning(R.positionFailed));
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
      toast.success(R.finishedToast);
    } catch (reason) {
      autoFinishing.current = false;
      toast.error(reason instanceof Error ? reason.message : R.finishFailed);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status" className="sim-loading">{R.loading}</p>;
  if (error || !simulation || !question) return <Alert variant="destructive"><CircleAlert /><AlertTitle>{R.unavailable}</AlertTitle><AlertDescription>{error || R.noQuestions}</AlertDescription></Alert>;

  const finished = simulation.status === "Finalizado";
  return <AlertDialog open={confirmFinish} onOpenChange={setConfirmFinish}><div className="question-reading mx-auto max-w-6xl" data-simulation-runner="" data-status={simulation.status} style={readingCssVars(readingPreferences)}>
    <header className="sim-run-heading"><p>{finished ? R.resultHeading : R.inProgress}</p><h1 className="heading-editorial">{simulation.title || t.simBuilder.fallbackTitle(simulation.id)}</h1></header>
    <div className="sim-run-toolbar">
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm"><span className="font-medium">{R.questionOf(position + 1, simulation.totalQuestions)}</span><span>{R.answeredSummary(answeredCount, simulation.totalQuestions - answeredCount)}</span></div><Progress aria-label={R.progress} className="sim-progress mt-2" value={simulation.totalQuestions ? (answeredCount / simulation.totalQuestions) * 100 : 0} /></div>
      {simulation.timerMode !== "Sem cronômetro" ? <div role="timer" aria-label={finished ? R.timeUsed : remaining === null ? R.timeElapsed : R.timeRemaining} className={`sim-clock ${!finished && remaining !== null && remaining < 300 ? "sim-clock-warning" : ""}`}><Clock3 aria-hidden="true" className="size-4" /><span className="sim-clock-label">{finished ? R.timeUsed : remaining === null ? R.timeElapsed : R.timeRemaining}</span>{finished ? formatClock(simulation.elapsedSeconds) : formatClock(remaining === null ? elapsed : remaining)}</div> : null}
      <ReadingSettings />
      {!finished ? <AlertDialogTrigger asChild><Button variant="destructive" disabled={saving} onClick={() => setConfirmFinish(true)}><Flag /> {R.finish}</Button></AlertDialogTrigger> : <Button variant="outline" asChild><a href="/mock-exams/history">{R.backToHistory}</a></Button>}
    </div>

    {finished ? <FinalSummary simulation={simulation} /> : null}

      <details className="sim-question-map" open><summary>{R.map}</summary><div><div className="sim-map-grid">{simulation.questions.map((item, index) => <button type="button" key={item.simulationQuestionId} disabled={saving} aria-label={R.goTo(index+1, item.answeredAt ? item.selectedOption ? R.answered : R.savedBlankState : R.unanswered)} aria-current={index===position ? "step" : undefined} onClick={() => goTo(index)} title={R.mapTitle(index+1, index===position, item.answeredAt ? item.selectedOption ? R.answered : R.savedBlankState : R.unanswered)} className={`sim-map-item control-focus ${index === position ? "border-primary bg-primary text-primary-foreground" : item.answeredAt ? item.selectedOption ? "bg-secondary" : "sim-map-blank" : "bg-card hover:bg-muted"}`}>{index + 1}{item.answeredAt ? <span aria-hidden="true" className="absolute right-1 top-0.5 text-[10px]">{item.selectedOption ? "✓" : "—"}</span> : null}</button>)}</div><div className="sim-map-legend"><p><span className="mr-2 inline-block size-3 rounded-sm bg-secondary">✓</span>{R.legendAnswered}</p><p><span className="sim-map-blank mr-2 inline-block size-3 rounded-sm border" />{R.legendBlank}</p><p><span className="mr-2 inline-block size-3 rounded-sm border bg-card" />{R.legendUnanswered}</p></div></div></details>
    <div className="sim-question-layout">
      <Card className="sim-question study-sheet"><CardHeader className="sim-question-meta"><div className="flex flex-wrap items-center gap-2"><span className="sim-source">{enumLabel(t, "sourceType", question.sourceType)}</span><strong className="sim-taxonomy">{question.disciplineName}</strong>{question.topicName ? <span className="sim-taxonomy">{topicLabel(t, question.topicName)}</span> : null}<span className="sim-exam">{[question.board, question.organization, question.contest, question.role, question.year, question.originalNumber ? R.originalNumber(String(question.originalNumber)) : null].filter(Boolean).join(" · ")}</span></div></CardHeader><CardContent className="sim-question-content space-y-6">
        {question.baseTextContent ? <section className="study-base"><h2 className="mb-3 text-sm font-semibold">{question.baseTextTitle || R.passage}</h2><StudyText className="study-prose" text={question.baseTextContent} /><MediaGallery images={question.baseTextImages} label={R.passageImages}/></section> : null}
        <StudyText className="study-prose study-statement" text={question.statement} />
        <MediaGallery images={question.images} label={R.questionImages} />
        <RadioGroup aria-label={R.options} value={selectedOption} onValueChange={setSelectedOption} disabled={finished || saving} className="gap-3">{question.options?.map((option) => {
          const correctOption = finished && question.answerKey === option.label;
          const selectedWrong = finished && question.selectedOption === option.label && !correctOption;
          return <label key={option.label} data-answer-state={correctOption ? "correct" : selectedWrong ? "incorrect" : selectedOption === option.label ? "selected" : "normal"} data-finished={finished} className={`answer-option ${correctOption ? "tone-success" : selectedWrong ? "tone-error" : selectedOption === option.label ? "border-primary bg-secondary" : "hover:bg-muted/35"}`}><RadioGroupItem value={option.label} className="mt-1 shrink-0" /><strong className="answer-marker">{option.label})</strong><span className="answer-content">{option.content}</span>{correctOption ? <span className="answer-label inline-flex items-center gap-1"><CheckCircle2 className="size-4"/>{R.correctOption}</span> : selectedWrong ? <span className="answer-label inline-flex items-center gap-1"><XCircle className="size-4"/>{R.yourAnswer}</span> : null}</label>;
        })}</RadioGroup>
        {!finished ? <div className="border-t pt-5"><Label className="mb-3 block">{R.confidence}</Label><RadioGroup aria-label={R.confidence} disabled={saving} value={confidence} onValueChange={setConfidence} className="confidence-options">{[["Seguro",R.confidentDetail],["Dúvida",R.unsureDetail],["Chute",R.guessDetail]].map(([value, detail]) => <label key={value} className={`flex gap-3 rounded-xl border p-3 ${confidence === value ? "border-primary bg-secondary" : "bg-card"}`}><RadioGroupItem value={value} className="mt-1" /><span><strong className="block">{enumLabel(t, "confidence", value)}</strong><span className="text-xs text-muted-foreground">{detail}</span></span></label>)}</RadioGroup></div> : <SimulationCorrection question={question} />}
      </CardContent><CardFooter className="sim-question-actions">{!finished ? <><Button variant="ghost" disabled={saving} onClick={() => saveAnswer(true)}>{R.saveBlank}</Button><Button disabled={saving || !selectedOption} onClick={() => saveAnswer(false)}>{R.saveAnswer}</Button></> : <span className="text-sm text-muted-foreground">{R.recordedConfidence} <strong>{enumLabel(t, "confidence", question.confidence)}</strong></span>}</CardFooter></Card>


    </div>

    <div className="sim-question-navigation"><Button variant="outline" disabled={saving || position === 0} onClick={() => goTo(position - 1)}><ArrowLeft /> {R.previous}</Button><Button variant="outline" disabled={saving || position >= simulation.questions.length - 1} onClick={() => goTo(position + 1)}>{R.next} <ArrowRight /></Button></div>

    <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{R.finishTitle}</AlertDialogTitle><AlertDialogDescription>{answerChanged ? R.finishCurrent : ""}{R.finishBody(simulation.totalQuestions - answeredCount)}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{R.keepAnswering}</AlertDialogCancel><AlertDialogAction onClick={finishSimulation}>{R.finishAndGrade}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
  </div></AlertDialog>;
}

function FinalSummary({ simulation }: { simulation: SimulationDetail }) {
  const { t, formatPercent } = useI18n();
  const R = t.simRunner;
  const byDiscipline=new Map<string,{correct:number;total:number}>();
  for(const question of simulation.questions){const current=byDiscipline.get(question.disciplineName)||{correct:0,total:0};current.total++;if(question.isCorrect===true)current.correct++;byDiscipline.set(question.disciplineName,current);}
  return <section className="sim-final-summary" aria-labelledby="sim-results-title"><h2 id="sim-results-title">{R.results}</h2><div className="sim-summary-strip"><Summary label={R.correct} value={simulation.correctCount} detail={R.correctDetail(simulation.errorCount, simulation.blankCount)} /><Summary label={R.gross} value={formatPercent(simulation.grossPercent)} detail={R.questions(simulation.totalQuestions)} /><Summary label={R.mastery} value={formatPercent(simulation.masteryPercent)} detail={R.masteryDetail} /><Summary label={R.confident} value={simulation.safeCorrectCount} detail={R.unsureCount(simulation.doubtCorrectCount)} /><Summary label={R.totalTime} value={formatClock(simulation.elapsedSeconds)} detail={R.guessCount(simulation.guessCorrectCount)} /></div><div className="sim-discipline-results"><strong>{R.bySubject}</strong>{[...byDiscipline].map(([name,result])=><span key={name}>{name}: <strong>{result.correct}/{result.total}</strong></span>)}</div></section>;
}

function Summary({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <div className="sim-summary-metric"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-medium">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>;
}

function SimulationCorrection({ question }: { question: SimulationQuestion }) {
  const { t } = useI18n();
  const R = t.simRunner;
  const correct = question.isCorrect === true;
  return <div className="sim-correction space-y-4"><Alert role="status" className={question.result === "BRANCO" || question.result === "SEM GABARITO" ? "tone-neutral" : question.result === "ACERTO COM DÚVIDA" || question.result === "ACERTO POR CHUTE" ? "tone-warning" : correct ? "tone-success" : "tone-error"}>{question.result === "BRANCO" || question.result === "SEM GABARITO" ? <CircleAlert /> : correct ? <CheckCircle2 /> : <XCircle />}<AlertTitle>{R.result(enumLabel(t, "result", question.result))}</AlertTitle><AlertDescription><p>{R.answerValue} <strong>{question.selectedOption || R.blank}</strong></p><p>{R.answerKey} <strong>{question.answerKey || R.notIdentified}</strong></p><p>{R.confidenceValue} <strong>{enumLabel(t, "confidence", question.confidence)}</strong></p></AlertDescription></Alert><section className="study-comment"><div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="font-bold">{R.commentTitle}</h2>{question.comment ? <span className="sim-source">{enumLabel(t, "commentOrigin", question.commentOrigin)}</span> : null}</div>{question.comment ? <StudyText className="study-prose" text={question.comment} /> : <p className="text-muted-foreground">{R.noComment}</p>}</section></div>;
}
