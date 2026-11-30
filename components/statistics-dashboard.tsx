"use client";

import "./statistics.css";

import { useEffect, useState } from "react";
import { ShieldCheck, Target } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { PageHeading } from "@/components/page-heading";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { StatisticsData, TopicPerformance } from "@/lib/types";

const sourceTypes = ["Todas", "Oficial", "Material externo", "Manual", "Gerada por IA"];

export function StatisticsDashboard() {
  const [period, setPeriod] = useState("30d");
  const [sourceType, setSourceType] = useState("Todas");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<StatisticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ period, sourceType });
        if (period === "custom" && from) params.set("from", from);
        if (period === "custom" && to) params.set("to", to);
        const response = await fetch(`/api/statistics?${params}`, { cache: "no-store", signal: controller.signal });
        const payload = (await response.json()) as StatisticsData & { error?: string };
        if (!response.ok) throw new Error(payload.error);
        setData(payload);
      } catch (reason) {
        if ((reason as Error).name !== "AbortError") setError(reason instanceof Error ? reason.message : "Estatísticas indisponíveis.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [period, sourceType, from, to]);

  return (
    <div data-statistics="">
      <PageHeading eyebrow="Desempenho" title="Estatísticas" description="Consulte os resultados das tentativas corrigíveis no período e na origem selecionados." />
      <section className="statistics-filters" aria-labelledby="statistics-filters-title">
        <header className="statistics-heading"><h2 id="statistics-filters-title">Recorte de análise</h2><p>Questões anuladas ou sem gabarito e tentativas sem correção não entram nos indicadores.</p></header>
        <div className="statistics-filter-controls">
          <div><Label htmlFor="statistics-period">Período</Label><Select value={period} onValueChange={setPeriod}><SelectTrigger id="statistics-period" aria-label="Período"><SelectValue /></SelectTrigger><SelectContent data-statistics-select=""><SelectItem value="today">Hoje</SelectItem><SelectItem value="7d">7 dias</SelectItem><SelectItem value="30d">30 dias</SelectItem><SelectItem value="all">Geral</SelectItem><SelectItem value="custom">Personalizado</SelectItem></SelectContent></Select></div>
          <div><Label htmlFor="statistics-source">Origem atual da questão</Label><Select value={sourceType} onValueChange={setSourceType}><SelectTrigger id="statistics-source" aria-label="Origem"><SelectValue /></SelectTrigger><SelectContent data-statistics-select="">{sourceTypes.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
          {period === "custom" ? <><div><Label htmlFor="statistics-from">De</Label><Input id="statistics-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></div><div><Label htmlFor="statistics-to">Até</Label><Input id="statistics-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></div></> : null}
        </div>
      </section>

      <div className="statistics-content" aria-busy={loading}>
      {error ? <div className="statistics-error" role="alert"><h2>Cálculo indisponível</h2><p>{error}</p></div> : loading || !data ? <div className="statistics-loading"><p role="status">Calculando estatísticas…</p><div>{[0,1,2,3].map((item) => <Skeleton key={item} className="statistics-skeleton" aria-hidden="true" />)}</div></div> : (
        <>
          <section className="statistics-overview" aria-labelledby="statistics-overview-title">
            <header className="statistics-heading"><h2 id="statistics-overview-title">Visão geral</h2><p>Cada tentativa elegível é considerada, inclusive respostas em branco. Repetições da mesma questão contam separadamente.</p></header>
            <dl className="statistics-metrics">
              <Metric label="Respostas consideradas" value={data.summary.considered} detail={`${data.summary.correct} acertos · ${data.summary.errors} erros · ${data.summary.blanks} brancos`} />
              <Metric label="Percentual bruto" value={`${data.summary.grossPercent}%`} detail="Acertos / respostas válidas, incluindo brancos no denominador" />
              <Metric label="Domínio" value={`${data.summary.masteryPercent}%`} detail="Seguro 1,00 · dúvida 0,60 · chute 0,25" accent />
              <Metric label="Acertos seguros" value={data.summary.safeCorrect} detail={`${data.summary.doubts} dúvidas · ${data.summary.guesses} chutes`} />
            </dl>
            <p className="statistics-note">Dúvidas e chutes incluem tentativas certas e erradas. No domínio, os pesos se aplicam aos acertos; erros e brancos têm peso zero. Ambos os percentuais usam o total de respostas consideradas.</p>
            {data.summary.considered===0?<p className="statistics-no-basis" role="status">Nenhuma tentativa considerada neste recorte. Os percentuais 0% são a convenção da API quando não há base de cálculo; não representam uma taxa observada.</p>:null}
          </section>

          <div className="statistics-analysis">
            <section className="statistics-timeline" aria-labelledby="statistics-timeline-title">
              <header className="statistics-heading"><h2 id="statistics-timeline-title">Evolução temporal</h2><p id="statistics-timeline-description">Percentuais de 0 a 100% por dia, no horário de Brasília. Somente dias com tentativas válidas são exibidos; as linhas ligam observações e não representam valores nos dias ausentes.</p></header>
              {data.timeline.length ? <>
                <div className="statistics-chart-description"><span>Bruto · linha contínua</span><span>Domínio · linha tracejada</span></div>
                <ChartContainer aria-label="Evolução de percentual bruto e domínio" aria-describedby="statistics-timeline-description" className="statistics-chart h-[300px] w-full aspect-auto" config={{ grossPercent: { label: "Bruto", color: "var(--chart-1)" }, masteryPercent: { label: "Domínio", color: "var(--chart-2)" } }}>
                  <LineChart accessibilityLayer data={data.timeline} margin={{ left: 0, right: 18, top: 8, bottom: 0 }}><CartesianGrid vertical={false} /><XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={24} /><YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={34} /><ChartTooltip content={<ChartTooltipContent />} /><ChartLegend content={<ChartLegendContent />} /><Line isAnimationActive={false} type="monotone" dataKey="grossPercent" stroke="var(--color-grossPercent)" strokeWidth={2.5} dot={false} /><Line isAnimationActive={false} type="monotone" dataKey="masteryPercent" strokeDasharray="5 4" stroke="var(--color-masteryPercent)" strokeWidth={2.5} dot={false} /></LineChart>
                </ChartContainer>
                <details className="statistics-timeline-values"><summary>Consultar valores por dia</summary><table><caption>Valores exatos das observações, sem preenchimento de dias ausentes</caption><thead><tr><th scope="col">Dia</th><th scope="col">Consideradas</th><th scope="col">Bruto</th><th scope="col">Domínio</th></tr></thead><tbody>{data.timeline.map((day)=><tr key={day.date}><th scope="row">{day.date}</th><td data-label="Consideradas">{day.considered}</td><td data-label="Bruto">{day.grossPercent}%</td><td data-label="Domínio">{day.masteryPercent}%</td></tr>)}</tbody></table></details>
              </> : <EmptyStats />}
            </section>
            <section className="statistics-insights" aria-labelledby="statistics-insights-title">
              <header className="statistics-heading"><h2 id="statistics-insights-title">Assuntos em foco</h2><p>Seleções fornecidas pelo sistema, conforme a classificação atual das questões.</p></header>
              <div><InsightCard icon={ShieldCheck} title="Assunto mais forte" item={data.strongestTopic} empty="É preciso ter ao menos 5 respostas no mesmo assunto." />
              <InsightCard icon={Target} title="Assunto para revisar" item={data.reviewTopic} empty="Nenhum assunto com respostas consideradas neste recorte." review /></div>
            </section>
          </div>

          <section className="statistics-detail" aria-labelledby="statistics-detail-title">
            <header className="statistics-heading"><h2 id="statistics-detail-title">Desempenho detalhado</h2><p id="statistics-current-classification">Disciplina, assunto e subassunto correspondem à classificação atual da questão, sem snapshot da data da tentativa. A origem também é a atual.</p><p>Bruto e domínio usam as respostas consideradas de cada linha. Brancos entram no denominador; dúvidas e chutes incluem acertos e erros.</p></header>
            <Tabs defaultValue="discipline"><TabsList aria-label="Agrupar desempenho por classificação atual"><TabsTrigger value="discipline">Disciplina</TabsTrigger><TabsTrigger value="topic">Assunto</TabsTrigger><TabsTrigger value="subtopic">Subassunto</TabsTrigger></TabsList><TabsContent value="discipline"><PerformanceTable rows={data.byDiscipline} /></TabsContent><TabsContent value="topic"><PerformanceTable rows={data.byTopic} /></TabsContent><TabsContent value="subtopic"><PerformanceTable rows={data.bySubtopic} /></TabsContent></Tabs>
          </section>
        </>
      )}
      </div>
    </div>
  );
}

function Metric({ label, value, detail, accent = false }: { label: string; value: string | number; detail: string; accent?: boolean }) {
  return <div className="statistics-metric" data-accent={accent||undefined}><dt>{label}</dt><dd><strong>{value}</strong><p>{detail}</p></dd></div>;
}

function InsightCard({ icon: Icon, title, item, empty, review = false }: { icon: typeof ShieldCheck; title: string; item?: TopicPerformance | null; empty: string; review?: boolean }) {
  return <article className="statistics-insight"><h3><Icon aria-hidden="true" />{title}</h3>{item ? <><p className="statistics-insight-name">{item.topicName}</p><p className="statistics-insight-discipline">{item.disciplineName}</p><div className="statistics-insight-values"><strong className={review ? "text-[var(--warning)]" : "text-[var(--success)]"}>{item.masteryPercent}% domínio</strong><span>{item.considered} respostas</span></div></> : <p className="statistics-insight-empty">{empty}</p>}</article>;
}

function PerformanceTable({ rows }: { rows: TopicPerformance[] }) {
  if (!rows.length) return <EmptyStats />;
  return <div className="statistics-performance overflow-x-auto"><Table className="responsive-table [--table-min-width:62rem]" aria-describedby="statistics-current-classification"><caption>Resultados por classificação atual — percentuais e contagens do recorte</caption><TableHeader><TableRow><TableHead scope="col">Recorte</TableHead><TableHead scope="col">Respondidas</TableHead><TableHead scope="col">Acertos</TableHead><TableHead scope="col">Erros</TableHead><TableHead scope="col">Dúvidas</TableHead><TableHead scope="col">Chutes</TableHead><TableHead scope="col">Bruto</TableHead><TableHead scope="col">Domínio</TableHead></TableRow></TableHeader><TableBody>{rows.map((row, index) => <TableRow key={`${row.disciplineId}-${row.topicId}-${row.subtopic}-${index}`}><TableCell data-label="Recorte"><p className="statistics-group-name">{row.subtopic || row.topicName}</p><p className="statistics-group-context">{row.disciplineName}{row.subtopic ? ` · ${row.topicName}` : ""}</p></TableCell><TableCell data-label="Respondidas">{row.considered}</TableCell><TableCell data-label="Acertos">{row.correct}</TableCell><TableCell data-label="Erros">{row.errors}</TableCell><TableCell data-label="Dúvidas">{row.doubts}</TableCell><TableCell data-label="Chutes">{row.guesses}</TableCell><TableCell data-label="Bruto">{row.grossPercent}%</TableCell><TableCell data-label="Domínio"><div className="statistics-mastery"><Progress value={row.masteryPercent} aria-label="Domínio do recorte" /><strong>{row.masteryPercent}%</strong></div></TableCell></TableRow>)}</TableBody></Table></div>;
}

function EmptyStats() { return <p className="statistics-empty">Nenhuma tentativa válida neste recorte.</p>; }
