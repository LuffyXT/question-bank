"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Brain, CircleAlert } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReviewItem } from "@/lib/types";

export function RecommendedReview() {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/review?limit=100", { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { items?: ReviewItem[]; error?: string };
        if (!response.ok) throw new Error(payload.error);
        setItems(payload.items || []);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Revisão indisponível."))
      .finally(() => setLoading(false));
  }, []);

  const active = items.filter((item) => item.priorityLevel !== "Dominada" && item.status !== "Anulada");
  const subjects = useMemo(() => {
    const grouped = new Map<string, { discipline: string; topic: string; questions: number; high: number; score: number; mastery: number }>();
    for (const item of active) {
      const key = `${item.disciplineId}:${item.topicId || 0}:${item.topicName || "Sem assunto"}`;
      const current = grouped.get(key) || { discipline: item.disciplineName, topic: item.topicName || "Sem assunto", questions: 0, high: 0, score: 0, mastery: item.topicMasteryPercent };
      current.questions += 1;
      current.high += item.priorityLevel === "Alta" ? 1 : 0;
      current.score = Math.max(current.score, item.priorityScore);
      grouped.set(key, current);
    }
    return [...grouped.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  }, [active]);

  function reviewHref() {
    const ids = active.slice(0, 20).map((item) => item.id);
    if (!ids.length) return null;
    const params = new URLSearchParams({ ids: ids.join(","), quantity: String(ids.length), mode: "Revisão recomendada", review: "1", autostart: "1" });
    return `/resolver?${params}`;
  }

  return <>
    <PageHeading eyebrow="Estudo adaptativo determinístico" title="Revisão recomendada" description="A prioridade combina histórico, tempo sem revisão, domínio do assunto e marcações manuais. Nenhuma IA é usada." actions={reviewHref()?<Button asChild><a href={reviewHref()!}>Revisar agora <ArrowRight /></a></Button>:<Button disabled>Revisar agora <ArrowRight /></Button>} />
    {error ? <Alert variant="destructive"><CircleAlert /><AlertTitle>Recomendação indisponível</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : loading ? <Skeleton className="h-96 rounded-lg" /> : active.length ? <>
      <section className="grid gap-4 md:grid-cols-3"><Card className="shadow-none"><CardContent className="p-5"><p className="text-sm text-muted-foreground">Questões prioritárias</p><p className="mt-2 text-2xl font-medium tabular-nums">{active.length}</p></CardContent></Card><Card className="shadow-none"><CardContent className="p-5"><p className="text-sm text-muted-foreground">Prioridade alta</p><p className="mt-2 text-2xl font-medium tabular-nums text-[var(--warning)]">{active.filter((item) => item.priorityLevel === "Alta").length}</p></CardContent></Card><Card className="shadow-none"><CardContent className="p-5"><p className="text-sm text-muted-foreground">Assuntos envolvidos</p><p className="mt-2 text-2xl font-medium tabular-nums">{subjects.length}</p></CardContent></Card></section>
      <div className="mt-6 grid gap-6 xl:grid-cols-[.8fr_1.2fr]"><Card className="shadow-none"><CardHeader><CardTitle className="text-lg">Assuntos prioritários</CardTitle></CardHeader><CardContent className="space-y-4">{subjects.map((subject) => <div key={`${subject.discipline}-${subject.topic}`} className="rounded-xl border p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{subject.topic}</p><p className="text-xs text-muted-foreground">{subject.discipline}</p></div><Badge variant="outline">{subject.questions} questões</Badge></div><div className="mt-3 flex items-center gap-3"><Progress value={subject.mastery} /><span className="text-xs font-medium">{subject.mastery}%</span></div>{subject.high ? <p className="mt-2 text-xs text-[var(--warning)]">{subject.high} em prioridade alta</p> : null}</div>)}</CardContent></Card>
      <Card className="shadow-none"><CardHeader><CardTitle className="text-lg">Fila equilibrada</CardTitle></CardHeader><CardContent className="space-y-3">{active.slice(0, 20).map((item, index) => <div key={item.id} className="flex items-center gap-4 rounded-xl border p-4"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary font-semibold">{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate font-medium">Questão #{item.id} · {item.topicName || "Sem assunto"}</p><p className="text-xs text-muted-foreground">{item.disciplineName} · {item.errorCount} erros · {item.doubtCount} dúvidas · {item.guessCount} chutes</p></div><div className="text-right"><Badge variant={item.priorityLevel === "Alta" ? "destructive" : "outline"}>{item.priorityLevel}</Badge><p className="mt-1 text-xs text-muted-foreground">{item.priorityScore} pontos</p></div></div>)}</CardContent></Card></div>
    </> : <Card><CardContent className="flex flex-col items-center py-16 text-center"><span className="grid size-14 place-items-center rounded-lg bg-secondary"><Brain /></span><h2 className="mt-4 font-semibold">Nenhuma revisão pendente</h2><p className="mt-2 text-sm text-muted-foreground">Erros, dúvidas, chutes e marcações manuais alimentarão esta fila.</p></CardContent></Card>}
  </>;
}
