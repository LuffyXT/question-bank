"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type Impact = { name: string; dependencies: Array<{ label: string; count: number; consequence: string }>; requiresPermanent: boolean };
export type QuestionDeleted = { id: number; deletedAttempts?: number; removedFromSimulations?: number; removedImages?: number; message?: string };

const EXCERPT = 160;

/**
 * Permanent deletion of a saved question: asks for the impact (GET ?impact=1), shows what will be
 * removed with it and requires a second confirmation when there is history. The dialog closes only
 * after the server confirms; on error it stays open for another try. It opens when questionId is set.
 */
export function QuestionDeleteDialog({ questionId, onClose, onDeleted }: { questionId: number | null; onClose: () => void; onDeleted: (result: QuestionDeleted) => void | Promise<void> }) {
  // Remounted per question: every opening starts by fetching the impact, with no leftover state.
  return questionId === null ? null : <DeleteQuestionDialog key={questionId} questionId={questionId} onClose={onClose} onDeleted={onDeleted} />;
}

function DeleteQuestionDialog({ questionId, onClose, onDeleted }: { questionId: number; onClose: () => void; onDeleted: (result: QuestionDeleted) => void | Promise<void> }) {
  const { t } = useI18n();
  const d = t.deleteQuestion;
  const [impact, setImpact] = useState<Impact | null>(null);
  const [busy, setBusy] = useState(true);
  const [finalStep, setFinalStep] = useState(false);
  const [impactFailed, setImpactFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/questions/${questionId}?impact=1`, { cache: "no-store" })
      .then(async (response) => { const payload = await response.json() as { impact?: Impact; error?: string }; if (!response.ok || !payload.impact) throw new Error(payload.error); if (active) setImpact(payload.impact); })
      .catch((reason) => { if (!active) return; toast.error(reason instanceof Error && reason.message ? reason.message : d.impactFailed); setImpactFailed(true); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [questionId]);

  // Without an impact there is nothing to confirm: the dialog closes and no deletion is sent.
  useEffect(() => { if (impactFailed) onClose(); }, [impactFailed, onClose]);

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/questions/${questionId}${impact?.requiresPermanent ? "?permanent=1" : ""}`, { method: "DELETE" });
      const payload = await response.json() as QuestionDeleted & { error?: string };
      if (!response.ok) throw new Error(payload.error || d.deleteFailed);
      toast.success(d.deleted);
      await onDeleted({ ...payload, id: questionId });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : d.deleteFailed);
    } finally { setBusy(false); }
  }

  const excerpt = impact ? (impact.name.length > EXCERPT ? `${impact.name.slice(0, EXCERPT).trimEnd()}…` : impact.name) : "";
  return <AlertDialog open={!impactFailed} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <AlertDialogContent data-bank-deletion="" data-question-deletion="">
      <AlertDialogHeader>
        <AlertDialogTitle>{finalStep ? d.titleFinal(questionId) : d.title(questionId)}</AlertDialogTitle>
        <AlertDialogDescription>{finalStep ? d.descriptionFinal : busy && !impact ? d.checking : impact?.dependencies.length ? d.review : d.noHistory}</AlertDialogDescription>
      </AlertDialogHeader>
      {impact ? <blockquote className="question-delete-excerpt max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-muted px-3 py-2 text-sm">{excerpt}</blockquote> : null}
      {impact && !finalStep ? <p className="question-delete-warning rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-sm text-[var(--warning)]" role="note">{d.warning}{impact.dependencies.length ? d.warningMore : ""}</p> : null}
      {!finalStep && impact?.dependencies.length ? <ul className="max-h-56 space-y-2 overflow-y-auto text-sm">{impact.dependencies.map((entry) => <li key={entry.label} className="rounded-lg border p-2"><strong>{entry.count} {entry.label.toLowerCase()}</strong><span className="block text-muted-foreground">{entry.consequence}</span></li>)}</ul> : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>{t.common.cancel}</AlertDialogCancel>
        <AlertDialogAction disabled={busy || !impact} onClick={(event) => { event.preventDefault(); if (impact?.requiresPermanent && !finalStep) setFinalStep(true); else void remove(); }} className="bg-[var(--error)] text-[var(--error-bg)] hover:bg-[var(--error)]/90">{impact?.requiresPermanent && !finalStep ? d.continue : d.deletePermanently}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
