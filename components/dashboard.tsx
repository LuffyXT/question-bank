"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Preserve the existing native document navigation contract. */

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import type { DashboardData, TopicPerformance } from "@/lib/types";

const count = new Intl.NumberFormat("pt-BR");
const quantity = (value: number, singular: string, plural: string) => `${count.format(value)} ${value === 1 ? singular : plural}`;
const resultTone: Record<string, string> = {
  ACERTO: "success",
  "ACERTO SEGURO": "success",
  "ACERTO COM DÚVIDA": "warning",
  "ACERTO POR CHUTE": "warning",
  ERRO: "error",
  BRANCO: "neutral",
};

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as DashboardData & { error?: string };
        if (!response.ok) throw new Error(payload.error);
        setData(payload);
      })
      .catch((reason) => setError(reason.message || "Não foi possível carregar o painel."));
  }, []);

  return <DashboardView data={data} error={error} />;
}

// The live page and isolated review fixtures use this same presentation.
// Percentages, topic selection and review counts always come from the API.
export function DashboardView({ data, error = "" }: { data: DashboardData | null; error?: string }) {
  const today = data?.today;
  return (
    <div className="dashboard">
      <PageHeading
        title="Resumo do estudo"
        description="Atividade, revisão e desempenho."
        actions={<>
          <Button asChild><a href="/resolver">Resolver questões <ArrowRight aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/simulados">Simulados</a></Button>
        </>}
      />
      <div className="dashboard-session-link">
        <DashboardLink href="/resolver?quantity=20">Configurar sessão de 20 questões</DashboardLink>
      </div>

      {error ? (
        <section className="dashboard-error" role="alert">
          <h2>Resumo indisponível</h2>
          <p>{error}</p>
        </section>
      ) : !data ? (
        <section aria-label="Resumo de estudo" aria-busy="true">
          <p role="status" className="dashboard-note">Carregando resumo de estudo…</p>
          <div className="dashboard-metrics dashboard-loading" aria-hidden="true">
            {[0, 1, 2, 3].map((item) => <div key={item}><span /><strong /><span /></div>)}
          </div>
        </section>
      ) : (
        <>
          <section aria-label="Resumo de hoje e do banco">
            <dl className="dashboard-metrics">
              <Metric label="Respondidas hoje" value={count.format(data.answeredToday)} detail={`${quantity(data.correctToday, "acerto", "acertos")} · ${quantity(data.wrongToday, "erro", "erros")}${today ? ` · ${quantity(today.blanks, "branco", "brancos")}` : ""}`} />
              <Metric label="Acerto bruto hoje" value={today ? `${today.grossPercent}%` : "—"} detail={today ? quantity(today.considered, "resposta considerada", "respostas consideradas") : "Detalhamento de hoje indisponível"} />
              <Metric label="Domínio ponderado hoje" value={today ? `${today.masteryPercent}%` : "—"} detail={today ? `${quantity(today.safeCorrect, "acerto seguro", "acertos seguros")} · ${quantity(today.doubts, "dúvida", "dúvidas")} · ${quantity(today.guesses, "chute", "chutes")}` : "Detalhamento de hoje indisponível"} />
              <Metric label="Questões no banco" value={count.format(data.questionCount)} detail="Exclui questões anuladas" />
            </dl>
            {data.answeredToday === 0 ? <p className="dashboard-period-note">Nenhuma tentativa considerada hoje.</p> : null}
            {data.questionCount === 0 ? <p className="dashboard-period-note">Nenhuma questão não anulada no banco. <DashboardLink href="/nova">Cadastrar questão</DashboardLink> ou <DashboardLink href="/importar">importar prova</DashboardLink>.</p> : null}
          </section>

          <div className="dashboard-columns">
            <section className="dashboard-activity" aria-labelledby="dashboard-activity-title">
              <header className="dashboard-section-heading">
                <h2 id="dashboard-activity-title">Atividade recente</h2>
                <DashboardLink href="/historico">Ver histórico</DashboardLink>
              </header>
              <p className="dashboard-note">Últimas respostas, da mais recente para a mais antiga.</p>
              {data.recentAttempts.length ? (
                <ol className="dashboard-activity-list">
                  {data.recentAttempts.map((attempt) => (
                    <li key={attempt.id}>
                      <p className="dashboard-statement">{attempt.statement || `Questão #${attempt.questionId}`}</p>
                      <p className="dashboard-taxonomy">
                        {attempt.disciplineName}
                        {attempt.topicName ? ` · ${attempt.topicName}` : ""}
                      </p>
                      <div className="dashboard-attempt-detail">
                        <span>Alternativa: {attempt.selectedOption || "—"}</span>
                        {attempt.confidence ? <span>Certeza: {attempt.confidence}</span> : null}
                        <span className={`dashboard-result dashboard-result-${resultTone[attempt.result] || "neutral"}`}>{attempt.result}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="dashboard-empty">
                  <h3>Nenhuma tentativa registrada</h3>
                  <p>As respostas aparecerão aqui após uma sessão de estudo.</p>
                </div>
              )}
            </section>

            <div className="dashboard-insights">
              <section aria-labelledby="dashboard-review-title">
                <header className="dashboard-section-heading">
                  <h2 id="dashboard-review-title">Revisão</h2>
                  <DashboardLink href="/revisao">Abrir revisão</DashboardLink>
                </header>
                <p className="dashboard-review-count"><strong>{count.format(data.needsReview)}</strong> {data.needsReview === 1 ? "questão na revisão" : "questões na revisão"}</p>
                <p className="dashboard-note">Erros, dúvidas, chutes ou marcação manual.</p>
                {data.needsReview === 0 ? <p className="dashboard-period-note">Nenhuma questão na revisão no momento.</p> : null}
                <TopicSummary title="Assunto para revisar" topic={data.reviewTopic} empty="Ainda não há recomendação por assunto." tone="warning" />
                <TopicSummary title="Assunto mais forte" topic={data.strongestTopic} empty="Disponível após 5 respostas no mesmo assunto." tone="success" />
              </section>

              <section className="dashboard-performance" aria-labelledby="dashboard-performance-title">
                <header className="dashboard-section-heading"><h2 id="dashboard-performance-title">Desempenho geral</h2></header>
                <p className="dashboard-note">Todo o histórico considerado.</p>
                <dl className="dashboard-history-metrics">
                  <div><dt>Respostas consideradas</dt><dd>{count.format(data.overallAttempts)}</dd></div>
                  <div><dt>Acerto bruto</dt><dd>{data.grossAccuracy}%</dd></div>
                  <div><dt>Domínio ponderado</dt><dd>{data.masteryRate}%</dd></div>
                </dl>
                <p className="dashboard-note">Acerto bruto mede acertos nas respostas consideradas. Domínio ponderado também considera o grau de certeza.</p>
              </section>
            </div>
          </div>

          <section className="dashboard-complementary" aria-labelledby="dashboard-actions-title">
            <h2 id="dashboard-actions-title">Acervo e acompanhamento</h2>
            <nav aria-label="Ações complementares do estudo">
              <DashboardLink href="/banco">Banco de questões</DashboardLink>
              <DashboardLink href="/nova">Nova questão</DashboardLink>
              <DashboardLink href="/importar">Importar prova</DashboardLink>
              <DashboardLink href="/caderno">Caderno de erros</DashboardLink>
            </nav>
          </section>
        </>
      )}
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div><dt>{label}</dt><dd className="dashboard-metric-value">{value}</dd><dd className="dashboard-metric-detail">{detail}</dd></div>;
}

function TopicSummary({ title, topic, empty, tone }: { title: string; topic?: TopicPerformance | null; empty: string; tone: "success" | "warning" }) {
  return (
    <div className="dashboard-topic">
      <h3>{title}</h3>
      {topic ? <>
        <p className="dashboard-topic-name">{topic.topicName}</p>
        <p className="dashboard-taxonomy">{topic.disciplineName}</p>
        <p className="dashboard-topic-metric"><span className={`dashboard-result-${tone}`}>{topic.masteryPercent}% de domínio</span> · {quantity(topic.considered, "resposta", "respostas")}</p>
      </> : <p className="dashboard-note">{empty}</p>}
    </div>
  );
}

function DashboardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} className="dashboard-link control-focus">{children}</a>;
}
