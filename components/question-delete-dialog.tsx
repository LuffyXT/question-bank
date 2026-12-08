"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type Impact = { name: string; dependencies: Array<{ label: string; count: number; consequence: string }>; requiresPermanent: boolean };
export type QuestionDeleted = { id: number; deletedAttempts?: number; removedFromSimulations?: number; removedImages?: number; message?: string };

const EXCERPT = 160;

/**
 * Exclusão permanente de uma questão definitiva: consulta o impacto (GET ?impact=1), mostra o que será
 * removido junto e exige uma segunda confirmação quando há histórico. O diálogo só fecha após o servidor
 * confirmar; em erro, permanece aberto para nova tentativa. Abre quando questionId deixa de ser null.
 */
export function QuestionDeleteDialog({ questionId, onClose, onDeleted }: { questionId: number | null; onClose: () => void; onDeleted: (result: QuestionDeleted) => void | Promise<void> }) {
  // Remontado por questão: cada abertura começa consultando o impacto, sem estado residual.
  return questionId === null ? null : <DeleteQuestionDialog key={questionId} questionId={questionId} onClose={onClose} onDeleted={onDeleted} />;
}

function DeleteQuestionDialog({ questionId, onClose, onDeleted }: { questionId: number; onClose: () => void; onDeleted: (result: QuestionDeleted) => void | Promise<void> }) {
  const [impact, setImpact] = useState<Impact | null>(null);
  const [busy, setBusy] = useState(true);
  const [finalStep, setFinalStep] = useState(false);
  const [impactFailed, setImpactFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/questions/${questionId}?impact=1`, { cache: "no-store" })
      .then(async (response) => { const payload = await response.json() as { impact?: Impact; error?: string }; if (!response.ok || !payload.impact) throw new Error(payload.error); if (active) setImpact(payload.impact); })
      .catch((reason) => { if (!active) return; toast.error(reason instanceof Error && reason.message ? reason.message : "Não foi possível consultar os relacionamentos."); setImpactFailed(true); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [questionId]);

  // Sem impacto não há o que confirmar: o diálogo se fecha e nenhuma exclusão é enviada.
  useEffect(() => { if (impactFailed) onClose(); }, [impactFailed, onClose]);

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/questions/${questionId}${impact?.requiresPermanent ? "?permanent=1" : ""}`, { method: "DELETE" });
      const payload = await response.json() as QuestionDeleted & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível excluir.");
      toast.success("Questão excluída.");
      await onDeleted({ ...payload, id: questionId });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível excluir.");
    } finally { setBusy(false); }
  }

  const excerpt = impact ? (impact.name.length > EXCERPT ? `${impact.name.slice(0, EXCERPT).trimEnd()}…` : impact.name) : "";
  return <AlertDialog open={!impactFailed} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <AlertDialogContent data-bank-deletion="" data-question-deletion="">
      <AlertDialogHeader>
        <AlertDialogTitle>{finalStep ? `Confirmar exclusão permanente da questão #${questionId}?` : `Excluir questão #${questionId}?`}</AlertDialogTitle>
        <AlertDialogDescription>{finalStep ? "Esta ação removerá permanentemente os registros relacionados e não poderá ser desfeita." : busy && !impact ? "Consultando relacionamentos..." : impact?.dependencies.length ? "Confira os relacionamentos encontrados antes de decidir." : "Nenhum relacionamento histórico encontrado."}</AlertDialogDescription>
      </AlertDialogHeader>
      {impact ? <blockquote className="question-delete-excerpt max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-md border-l-4 border-[var(--border)] bg-muted px-3 py-2 text-sm">{excerpt}</blockquote> : null}
      {impact && !finalStep ? <p className="question-delete-warning rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-sm text-[var(--warning)]" role="note">A exclusão é permanente: a questão, suas alternativas e o comentário/resolução serão apagados e não poderão ser recuperados.{impact.dependencies.length ? " Os itens abaixo também serão afetados." : ""}</p> : null}
      {!finalStep && impact?.dependencies.length ? <ul className="max-h-56 space-y-2 overflow-y-auto text-sm">{impact.dependencies.map((entry) => <li key={entry.label} className="rounded-lg border p-2"><strong>{entry.count} {entry.label.toLowerCase()}</strong><span className="block text-muted-foreground">{entry.consequence}</span></li>)}</ul> : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
        <AlertDialogAction disabled={busy || !impact} onClick={(event) => { event.preventDefault(); if (impact?.requiresPermanent && !finalStep) setFinalStep(true); else void remove(); }} className="bg-[var(--error)] text-[var(--error-bg)] hover:bg-[var(--error)]/90">{impact?.requiresPermanent && !finalStep ? "Continuar" : "Excluir permanentemente"}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
