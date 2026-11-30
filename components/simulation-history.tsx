"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import "./simulations.css";

import { useEffect, useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeading } from "@/components/page-heading";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SimulationSummary } from "@/lib/types";

type Impact = { name: string; dependencies: Array<{ label: string; count: number; consequence: string }> };
const PAGE_SIZE = 20;

function formatDate(value: string) {
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(normalized));
}

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, "0")).join(":");
}

export function SimulationHistory() {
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
        if (!response.ok) throw new Error(payload.error || "Histórico indisponível.");
        if (!active) return;
        const results = payload.simulations || [];
        setItems(results.slice(0, PAGE_SIZE));
        setHasMore(results.length > PAGE_SIZE);
        if (!results.length && page > 0) setPage(page - 1);
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Histórico indisponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, revision]);

  async function inspect(id: number) {
    if (checking !== null || deleting) return;
    setChecking(id);
    try {
      const response = await fetch(`/api/simulations/${id}?impact=1`, { cache: "no-store" });
      const payload = (await response.json()) as { impact?: Impact; error?: string };
      if (!response.ok || !payload.impact) throw new Error(payload.error || "Não foi possível consultar os vínculos.");
      setTarget({ id, impact: payload.impact });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível consultar os vínculos.");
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
      if (!response.ok || !payload.deleted) throw new Error(payload.error || "Não foi possível excluir o simulado.");
      setTarget(null);
      setLoading(true);
      setError("");
      if (items.length === 1 && page > 0) setPage(page - 1);
      else setRevision((value) => value + 1);
      toast.success("Simulado excluído. As questões originais foram preservadas.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível excluir o simulado.");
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
    <PageHeading title="Histórico de simulados" description="Retome provas em andamento ou consulte os resultados e a correção." actions={<Button asChild><a href="/simulados"><Plus /> Criar simulado</a></Button>} />
    {loading ? <p role="status" className="sim-loading">Carregando histórico de simulados…</p> : error ? <div role="alert" className="sim-history-error">{error}</div> : items.length ? <>
      <div className="sim-history-container"><div className="overflow-x-auto"><Table className="responsive-table [--table-min-width:54rem] sim-history-table" role="table"><TableHeader><TableRow><TableHead className="min-w-16">ID</TableHead><TableHead className="w-[30%] min-w-[220px]">Simulado</TableHead><TableHead className="min-w-36">Data</TableHead><TableHead className="min-w-24">Questões</TableHead><TableHead className="min-w-24">Tempo</TableHead><TableHead className="min-w-20">Bruto</TableHead><TableHead className="min-w-24">Domínio</TableHead><TableHead className="min-w-24">Status</TableHead><TableHead className="min-w-40">Ações</TableHead></TableRow></TableHeader><TableBody>{items.map((item) => <TableRow key={item.id}><TableCell data-label="ID" className="font-mono text-xs">#{item.id}</TableCell><TableCell data-label="Simulado" className="font-medium">{item.title || `Simulado #${item.id}`}</TableCell><TableCell data-label="Data" className="text-sm">{formatDate(item.startedAt)}</TableCell><TableCell data-label="Questões">{item.totalQuestions}</TableCell><TableCell data-label="Tempo" className="font-mono text-xs">{item.status === "Finalizado" ? formatDuration(item.elapsedSeconds) : "Em curso"}</TableCell><TableCell data-label="Bruto">{item.status === "Finalizado" ? `${item.grossPercent}%` : "—"}</TableCell><TableCell data-label="Domínio">{item.status === "Finalizado" ? `${item.masteryPercent}%` : "—"}</TableCell><TableCell data-label="Status"><span className="sim-status">{item.status}</span></TableCell><TableCell data-label="Ações"><div className="flex flex-wrap gap-1"><Button size="sm" variant="ghost" asChild><a href={`/simulados/${item.id}`}>{item.status === "Finalizado" ? "Revisar" : "Continuar"} <ArrowRight /></a></Button><Button size="sm" variant="ghost" aria-label={`Excluir simulado ${item.title || `#${item.id}`}`} disabled={checking !== null || deleting} onClick={() => inspect(item.id)}><Trash2 /> Excluir</Button></div></TableCell></TableRow>)}</TableBody></Table></div></div>
      <div className="mt-4 flex items-center justify-between gap-3"><Button variant="outline" disabled={page === 0} onClick={() => navigate(page - 1)}>Anterior</Button><span className="text-sm text-muted-foreground">Página {page + 1}</span><Button variant="outline" disabled={!hasMore} onClick={() => navigate(page + 1)}>Próxima</Button></div>
    </> : <section className="sim-history-empty"><h2 className="mt-4 font-semibold">Nenhum simulado salvo</h2><Button asChild className="mt-4"><a href="/simulados">Criar o primeiro</a></Button></section>}
    <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open && !deleting) setTarget(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir simulado “{target?.impact.name}”?</AlertDialogTitle><AlertDialogDescription>Esta ação removerá permanentemente o simulado e seus dados internos. As questões originais continuarão no Banco de Questões.</AlertDialogDescription></AlertDialogHeader><div className="space-y-2 text-sm">{target?.impact.dependencies.map((entry) => <p key={entry.label}><strong>{entry.count} {entry.label.toLowerCase()}</strong> · {entry.consequence}</p>)}</div><AlertDialogFooter><AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={deleting} onClick={(event) => { event.preventDefault(); void remove(); }}>{deleting ? "Excluindo..." : "Excluir permanentemente"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
