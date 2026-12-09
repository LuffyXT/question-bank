"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import "./simulations.css";

import { useEffect, useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { enumLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { PageHeading } from "@/components/shell/page-heading";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SimulationSummary } from "@/lib/types";

type Impact = { name: string; dependencies: Array<{ label: string; count: number; consequence: string }> };
const PAGE_SIZE = 20;

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, "0")).join(":");
}

export function SimulationHistory() {
  const { t, formatDateTime, formatPercent } = useI18n();
  const H = t.simHistory;
  const [items, setItems] = useState<SimulationSummary[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [target, setTarget] = useState<{ id: number; impact: Impact } | null>(null);
  const [checking, setChecking] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/simulations?limit=${PAGE_SIZE + 1}&offset=${page * PAGE_SIZE}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { simulations?: SimulationSummary[]; error?: string };
        if (!response.ok) throw new Error(payload.error || H.unavailable);
        if (!active) return;
        const results = payload.simulations || [];
        setItems(results.slice(0, PAGE_SIZE));
        setHasMore(results.length > PAGE_SIZE);
        if (!results.length && page > 0) setPage(page - 1);
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : H.unavailable); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [page, revision]);

  async function inspect(id: number) {
    if (checking !== null || deleting) return;
    setChecking(id);
    try {
      const response = await fetch(`/api/simulations/${id}?impact=1`, { cache: "no-store" });
      const payload = (await response.json()) as { impact?: Impact; error?: string };
      if (!response.ok || !payload.impact) throw new Error(payload.error || H.impactFailed);
      setTarget({ id, impact: payload.impact });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : H.impactFailed);
    } finally {
      setChecking(null);
    }
  }

  async function remove() {
    if (!target || deleting) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/simulations/${target.id}?permanent=1`, { method: "DELETE" });
      const payload = (await response.json()) as { deleted?: boolean; error?: string };
      if (!response.ok || !payload.deleted) throw new Error(payload.error || H.deleteFailed);
      setTarget(null);
      setLoading(true);
      setError("");
      if (items.length === 1 && page > 0) setPage(page - 1);
      else setRevision((value) => value + 1);
      toast.success(H.deleted);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : H.deleteFailed);
    } finally {
      setDeleting(false);
    }
  }

  function navigate(nextPage: number) {
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  return <div data-simulation-history="">
    <PageHeading title={H.title} description={H.description} actions={<Button asChild><a href="/mock-exams"><Plus /> {H.create}</a></Button>} />
    {loading ? <p role="status" className="sim-loading">{H.loading}</p> : error ? <div role="alert" className="sim-history-error">{error}</div> : items.length ? <>
      <div className="sim-history-container"><div className="overflow-x-auto"><Table className="responsive-table [--table-min-width:54rem] sim-history-table" role="table"><TableHeader><TableRow><TableHead className="min-w-16">ID</TableHead><TableHead className="w-[30%] min-w-[220px]">{H.colExam}</TableHead><TableHead className="min-w-36">{H.colDate}</TableHead><TableHead className="min-w-24">{H.colQuestions}</TableHead><TableHead className="min-w-24">{H.colTime}</TableHead><TableHead className="min-w-20">{H.colGross}</TableHead><TableHead className="min-w-24">{H.colMastery}</TableHead><TableHead className="min-w-24">{H.colStatus}</TableHead><TableHead className="min-w-40">{H.colActions}</TableHead></TableRow></TableHeader><TableBody>{items.map((item) => <TableRow key={item.id}><TableCell data-col="id" data-label="ID" className="font-mono text-xs">#{item.id}</TableCell><TableCell data-col="exam" data-label={H.colExam} className="font-medium">{item.title || H.fallbackTitle(item.id)}</TableCell><TableCell data-col="date" data-label={H.colDate} className="text-sm">{formatDateTime(item.startedAt)}</TableCell><TableCell data-col="questions" data-label={H.colQuestions}>{item.totalQuestions}</TableCell><TableCell data-col="time" data-label={H.colTime} className="font-mono text-xs">{item.status === "Finalizado" ? formatDuration(item.elapsedSeconds) : H.running}</TableCell><TableCell data-col="gross" data-label={H.colGross}>{item.status === "Finalizado" ? formatPercent(item.grossPercent) : "—"}</TableCell><TableCell data-col="mastery" data-label={H.colMastery}>{item.status === "Finalizado" ? formatPercent(item.masteryPercent) : "—"}</TableCell><TableCell data-col="status" data-label={H.colStatus}><span className="sim-status">{enumLabel(t, "simulationStatus", item.status)}</span></TableCell><TableCell data-col="actions" data-label={H.colActions}><div className="flex flex-wrap gap-1"><Button size="sm" variant="ghost" asChild><a href={`/mock-exams/${item.id}`}>{item.status === "Finalizado" ? H.review : H.continue} <ArrowRight /></a></Button><Button size="sm" variant="ghost" aria-label={H.deleteLabel(item.title || `#${item.id}`)} disabled={checking !== null || deleting} onClick={() => inspect(item.id)}><Trash2 /> {H.delete}</Button></div></TableCell></TableRow>)}</TableBody></Table></div></div>
      <div className="mt-4 flex items-center justify-between gap-3"><Button variant="outline" disabled={page === 0} onClick={() => navigate(page - 1)}>{H.previous}</Button><span className="text-sm text-muted-foreground">{H.page(page + 1)}</span><Button variant="outline" disabled={!hasMore} onClick={() => navigate(page + 1)}>{H.next}</Button></div>
    </> : <section className="sim-history-empty"><h2 className="mt-4 font-semibold">{H.empty}</h2><Button asChild className="mt-4"><a href="/mock-exams">{H.createFirst}</a></Button></section>}
    <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open && !deleting) setTarget(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{H.confirmTitle(target?.impact.name ?? "")}</AlertDialogTitle><AlertDialogDescription>{H.confirmBody}</AlertDialogDescription></AlertDialogHeader><div className="space-y-2 text-sm">{target?.impact.dependencies.map((entry) => <p key={entry.label}><strong>{entry.count} {entry.label.toLowerCase()}</strong> · {entry.consequence}</p>)}</div><AlertDialogFooter><AlertDialogCancel disabled={deleting}>{H.cancel}</AlertDialogCancel><AlertDialogAction disabled={deleting} onClick={(event) => { event.preventDefault(); void remove(); }}>{deleting ? H.deleting : H.deletePermanently}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
