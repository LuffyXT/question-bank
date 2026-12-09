"use client";

import { useEffect, useMemo, useState } from "react";
import { SOURCE_TYPES } from "@/lib/canonical-values";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CircleAlert,
  RotateCcw,
  StarOff,
} from "lucide-react";
import { toast } from "sonner";
import { getMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/shell/page-heading";
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Discipline, ReviewItem, Topic } from "@/lib/types";

type Meta = { disciplines: Discipline[]; topics: Topic[] };

const initialFilters = {
  disciplineId: "all",
  topicId: "all",
  subtopic: "",
  board: "",
  contest: "",
  sourceType: "all",
  period: "all",
  reason: "all",
  status: "all",
};

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function periodRange(period: string) {
  if (period === "all") return {};
  const to = new Date();
  const from = new Date();
  if (period === "7d") from.setUTCDate(from.getUTCDate() - 6);
  if (period === "30d") from.setUTCDate(from.getUTCDate() - 29);
  return { from: isoDate(from), to: isoDate(to) };
}

function statusTone(status: string) {
  if (status === "Dominada") return "tone-success";
  if (status === "Melhorando") return "tone-info";
  return "tone-warning";
}

function priorityTone(priority: string) {
  if (priority === "Alta") return "tone-error";
  if (priority === "Média") return "tone-warning";
  if (priority === "Dominada") return statusTone("Dominada");
  return "tone-neutral";
}

export function ErrorNotebook() {
  const { t, formatDate: formatLocaleDate } = useI18n();
  const N = t.notebook;
  const formatDate = (value?: string | null) => value ? formatLocaleDate(value, { dateStyle: "short" }) : N.notReviewed;
  const [meta, setMeta] = useState<Meta>({ disciplines: [], topics: [] });
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState(initialFilters);
  const [quantity, setQuantity] = useState("10");
  const [customQuantity, setCustomQuantity] = useState("15");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const topics = useMemo(
    () => meta.topics.filter((topic) => filters.disciplineId === "all" || topic.disciplineId === Number(filters.disciplineId)),
    [meta.topics, filters.disciplineId],
  );

  useEffect(() => {
    getMeta()
      .then((payload) => {
        setMeta(payload);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : N.filtersFailed));
  }, [N]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ limit: "250" });
        if (filters.disciplineId !== "all") params.set("disciplineId", filters.disciplineId);
        if (filters.topicId !== "all") params.set("topicId", filters.topicId);
        if (filters.subtopic.trim()) params.set("subtopic", filters.subtopic.trim());
        if (filters.board.trim()) params.set("board", filters.board.trim());
        if (filters.contest.trim()) params.set("contest", filters.contest.trim());
        if (filters.sourceType !== "all") params.set("sourceType", filters.sourceType);
        if (filters.reason !== "all") params.set("reason", filters.reason);
        if (filters.status !== "all") params.set("status", filters.status);
        const range = periodRange(filters.period);
        if (range.from) params.set("from", range.from);
        if (range.to) params.set("to", range.to);
        const response = await fetch(`/api/review?${params}`, { cache: "no-store", signal: controller.signal });
        const payload = (await response.json()) as { items?: ReviewItem[]; total?: number; error?: string };
        if (!response.ok) throw new Error(payload.error);
        setItems(payload.items || []);
        setTotal(Number(payload.total || 0));
      } catch (reason) {
        if ((reason as Error).name !== "AbortError") {
          setError(reason instanceof Error ? reason.message : N.loadFailed);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [filters, N]);

  function updateFilter(name: keyof typeof initialFilters, value: string) {
    setFilters((current) => ({
      ...current,
      [name]: value,
      ...(name === "disciplineId" ? { topicId: "all" } : {}),
    }));
  }

  async function unmark(questionId: number) {
    const response = await fetch("/api/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId, marked: false }),
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(payload.error || N.unmarkFailed);
      return;
    }
    toast.success(N.unmarked);
    setItems((current) => current.map((item) => item.id === questionId ? { ...item, manualMarked: false } : item));
  }

  function reviewHref(recommendedOnly = false) {
    const candidates = items.filter((item) => item.status !== "Anulada");
    const requested = recommendedOnly
      ? 20
      : quantity === "all"
        ? candidates.length
        : quantity === "custom"
          ? Number(customQuantity)
          : Number(quantity);
    const ids = candidates.slice(0, Math.max(1, requested || 1)).map((item) => item.id);
    if (!ids.length) return null;
    const mode = recommendedOnly ? "Revisão recomendada" : "Caderno";
    const params = new URLSearchParams({
      ids: ids.join(","),
      quantity: String(ids.length),
      mode,
      review: "1",
      autostart: "1",
    });
    return `/practice?${params}`;
  }

  const highPriority = items.filter((item) => item.priorityLevel === "Alta").length;

  return (
    <>
      <PageHeading
        eyebrow={N.eyebrow}
        title={N.title}
        description={N.description}
        actions={reviewHref()?<Button asChild><a href={reviewHref()!}>{N.reviewQuestions} <ArrowRight /></a></Button>:<Button disabled>{N.reviewQuestions} <ArrowRight /></Button>}
      />

      <section className="mb-6 grid gap-4 md:grid-cols-3">
        <SummaryCard label={N.inNotebook} value={total} detail={N.inNotebookDetail} />
        <SummaryCard label={N.highPriority} value={highPriority} detail={N.highPriorityDetail} />
        <Card className="border-primary/20 bg-secondary/45 shadow-none">
          <CardContent className="flex h-full flex-col justify-between p-5">
            <div><p className="text-sm text-muted-foreground">{N.recommended}</p><p className="mt-2 font-semibold">{N.recommendedTitle}</p></div>
            {reviewHref(true)?<Button asChild className="mt-4" variant="secondary"><a href={reviewHref(true)!}><BookOpenCheck /> {N.reviewNow}</a></Button>:<Button className="mt-4" variant="secondary" disabled><BookOpenCheck /> {N.reviewNow}</Button>}
          </CardContent>
        </Card>
      </section>

      <Card className="mb-6 shadow-none">
        <CardHeader className="border-b"><CardTitle className="text-lg">{N.filters}</CardTitle></CardHeader>
        <CardContent className="grid gap-4 pt-5 sm:grid-cols-2 xl:grid-cols-4">
          <FilterSelect label={N.subject} value={filters.disciplineId} onChange={(value) => updateFilter("disciplineId", value)} options={[{ value: "all", label: N.allFemale }, ...meta.disciplines.map((item) => ({ value: String(item.id), label: item.name }))]} />
          <FilterSelect label={N.topic} value={filters.topicId} onChange={(value) => updateFilter("topicId", value)} options={[{ value: "all", label: N.allMale }, ...topics.map((item) => ({ value: String(item.id), label: item.name }))]} />
          <TextFilter label={N.subtopic} value={filters.subtopic} onChange={(value) => updateFilter("subtopic", value)} />
          <TextFilter label={N.board} value={filters.board} onChange={(value) => updateFilter("board", value)} />
          <TextFilter label={N.contest} value={filters.contest} onChange={(value) => updateFilter("contest", value)} />
          <FilterSelect label={N.source} value={filters.sourceType} onChange={(value) => updateFilter("sourceType", value)} options={["all", ...SOURCE_TYPES].map((value) => ({ value, label: value === "all" ? N.allFemale : enumLabel(t, "sourceType", value) }))} />
          <FilterSelect label={N.period} value={filters.period} onChange={(value) => updateFilter("period", value)} options={[{ value: "all", label: N.general }, { value: "today", label: N.today }, { value: "7d", label: N.days7 }, { value: "30d", label: N.days30 }]} />
          <FilterSelect label={N.reason} value={filters.reason} onChange={(value) => updateFilter("reason", value)} options={["all", "Erro", "Dúvida", "Chute", "Manual"].map((value) => ({ value, label: value === "all" ? N.allMale : N.reasons[value] ?? value }))} />
          <FilterSelect label={N.progress} value={filters.status} onChange={(value) => updateFilter("status", value)} options={["all", "Em revisão", "Melhorando", "Dominada"].map((value) => ({ value, label: value === "all" ? N.allFemale : enumLabel(t, "reviewStatus", value) }))} />
          <div className="flex items-end"><Button variant="outline" className="w-full" onClick={() => setFilters(initialFilters)}><RotateCcw /> {N.clearFilters}</Button></div>
        </CardContent>
      </Card>

      <Card className="mb-6 shadow-none">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-end">
          <FilterSelect label={N.quantityToReview} value={quantity} onChange={setQuantity} options={["5", "10", "20", "all", "custom"].map((value) => ({ value, label: value === "all" ? N.allQuestions : value === "custom" ? N.customQuantity : N.questions(value) }))} />
          {quantity === "custom" ? <TextFilter label={N.quantity} value={customQuantity} onChange={setCustomQuantity} type="number" /> : null}
          {reviewHref()?<Button className="sm:ml-auto" asChild><a href={reviewHref()!}>{N.startReview} <ArrowRight /></a></Button>:<Button className="sm:ml-auto" disabled>{N.startReview} <ArrowRight /></Button>}
        </CardContent>
      </Card>

      {error ? <Alert variant="destructive" className="mb-6"><CircleAlert /><AlertTitle>{N.unavailable}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      {loading ? <Skeleton className="h-96 rounded-lg" /> : items.length ? (
        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <Table className="responsive-table [--table-min-width:70rem]">
              <TableHeader><TableRow><TableHead className="min-w-16">ID</TableHead><TableHead className="w-[30%] min-w-[240px]">{N.colClassification}</TableHead><TableHead className="min-w-28">{N.colSource}</TableHead><TableHead className="min-w-40">{N.colLastAttempt}</TableHead><TableHead className="min-w-36">{N.colHistory}</TableHead><TableHead className="min-w-40">{N.colState}</TableHead><TableHead className="min-w-28 text-right">{N.colAction}</TableHead></TableRow></TableHeader>
              <TableBody>{items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell data-col="id" data-label="ID" className="font-mono text-xs">#{item.id}</TableCell>
                  <TableCell data-col="classification" data-label={N.colClassification}><p className="font-medium">{item.disciplineName}</p><p className="text-xs text-muted-foreground">{item.topicName ? topicLabel(t, item.topicName) : N.noTopic}{item.subtopic ? ` · ${item.subtopic}` : ""}{item.board ? ` · ${item.board}` : ""}{item.year ? ` · ${item.year}` : ""}</p></TableCell>
                  <TableCell data-col="source" data-label={N.colSource}><Badge variant="outline">{enumLabel(t, "sourceType", item.sourceType)}</Badge>{item.manualMarked ? <Badge className="ml-1" variant="secondary">{N.manual}</Badge> : null}</TableCell>
                  <TableCell data-label={N.colLastAttempt} className="text-sm"><p>{formatDate(item.lastAttemptAt)}</p><p className="text-xs text-muted-foreground">{item.lastResult ? enumLabel(t, "result", item.lastResult) : N.manualOnly}</p><p className="mt-1 text-xs text-muted-foreground">{N.reviewed(formatDate(item.lastReviewedAt))}</p></TableCell>
                  <TableCell data-label={N.colHistory} className="text-xs tabular-nums">{N.attempts(item.attemptCount)}<br />{N.counts(item.errorCount, item.doubtCount, item.guessCount)}</TableCell>
                  <TableCell data-label={N.colState}><div className="flex flex-col items-start gap-1"><Badge variant="outline" className={statusTone(item.reviewStatus)}>{enumLabel(t, "reviewStatus", item.reviewStatus)}</Badge><Badge variant="outline" className={priorityTone(item.priorityLevel)}>{N.priority(enumLabel(t, "level", item.priorityLevel), item.priorityScore)}</Badge></div></TableCell>
                  <TableCell data-col="action" data-label={N.colAction} className="text-right">{item.manualMarked ? <Button size="sm" variant="ghost" onClick={() => unmark(item.id)}><StarOff /> {N.unmark}</Button> : <span className="text-xs text-muted-foreground">{N.automatic}</span>}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
        </Card>
      ) : (
        <Card><CardContent className="flex flex-col items-center py-14 text-center"><CalendarClock className="size-10 text-muted-foreground" /><h2 className="mt-4 font-semibold">{N.emptyTitle}</h2><p className="mt-2 text-sm text-muted-foreground">{N.emptyHint}</p></CardContent></Card>
      )}
    </>
  );
}

function SummaryCard({ label, value, detail }: { label: string; value: number; detail: string }) {
  return <Card className="shadow-none"><CardContent className="p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-bold">{value}</p><p className="mt-2 text-xs text-muted-foreground">{detail}</p></CardContent></Card>;
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) {
  return <div><Label className="mb-2">{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

function TextFilter({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <div><Label className="mb-2">{label}</Label><Input aria-label={label} type={type} value={value} min={type === "number" ? 1 : undefined} onChange={(event) => onChange(event.target.value)} /></div>;
}
