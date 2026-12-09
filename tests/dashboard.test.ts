import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { loadUi } from "./helpers/ui-module.ts";
import { themeTokens, contrast, compiledDesignCss } from "./helpers/design-theme.ts";
import { dashboardFixture as fixture, emptyDashboard, worstDashboard, longStatement, dashboardScenarios } from "./fixtures/dashboard.ts";
import type { DashboardData } from "../lib/types";

const { DashboardView } = loadUi<typeof import("../components/dashboard/dashboard.tsx")>("components/dashboard/dashboard.tsx");
function render(data: DashboardData | null = fixture, error?: string) {
  const dom = new JSDOM(renderToStaticMarkup(h(DashboardView, { data, error })));
  return dom.window.document;
}
const metric = (doc: Document, label: string) => [...doc.querySelectorAll(".dashboard-metrics > div")].find((el) => el.querySelector("dt")?.textContent === label);

test("Dashboard preserva valores de hoje, acervo, revisão e histórico em escopos separados", () => {
  const d = render();
  assert.equal(metric(d, "Respondidas hoje")?.querySelector(".dashboard-metric-value")?.textContent, "12");
  assert.match(metric(d, "Respondidas hoje")?.textContent ?? "", /9 acertos · 2 erros · 1 branco/);
  assert.equal(metric(d, "Acerto bruto hoje")?.querySelector(".dashboard-metric-value")?.textContent, "75%");
  assert.equal(metric(d, "Domínio ponderado hoje")?.querySelector(".dashboard-metric-value")?.textContent, "68%");
  assert.match(metric(d, "Domínio ponderado hoje")?.textContent ?? "", /7 acertos seguros · 3 dúvidas · 1 chute/);
  assert.equal(metric(d, "Questões no banco")?.querySelector(".dashboard-metric-value")?.textContent, "261");
  assert.deepEqual([...d.querySelectorAll(".dashboard-history-metrics dd")].map(x => x.textContent), ["240", "79%", "64%"]);
  assert.match(d.querySelector(".dashboard-review-count")?.textContent ?? "", /18 questões na revisão/);
  assert.match(d.querySelector(".dashboard-performance")?.textContent ?? "", /Todo o histórico considerado/);
});

test("Dashboard exibe percentuais recebidos sem recomputar ou arredondar", () => {
  const data = structuredClone(fixture);
  data.today!.grossPercent = 67.125; data.today!.masteryPercent = 34.875;
  data.grossAccuracy = 81.625; data.masteryRate = 49.375;
  data.strongestTopic!.masteryPercent = 92.125; data.reviewTopic!.masteryPercent = 12.625;
  const d = render(data);
  // Formatação regional (pt-BR usa vírgula decimal), sem arredondar o valor recebido.
  for (const value of ["67,125%", "34,875%", "81,625%", "49,375%", "92,125%", "12,625%"]) assert.ok(d.body.textContent?.includes(value), value);
});

test("descrição do banco e da revisão corresponde ao contrato existente", () => {
  const text = render().body.textContent ?? "";
  assert.match(text, /Exclui questões anuladas/);
  assert.doesNotMatch(text, /Ativas ou em revisão|Qual será o próximo passo|Prática e revisão/);
  assert.match(text, /Erros, dúvidas, chutes ou marcação manual/);
  const api = readFileSync("worker/domain/api/dashboard/route.ts", "utf8");
  assert.match(api, /COUNT\(\*\) FROM questions WHERE status != 'Anulada'/);
  assert.match(api, /question_review_marks/);
});

test("atividade mantém quantidade, ordem, enunciados, classificação, alternativa e certeza", () => {
  const d = render();
  const rows = [...d.querySelectorAll(".dashboard-activity-list li")];
  assert.equal(rows.length, fixture.recentAttempts.length);
  for (const [i, row] of rows.entries()) {
    const a = fixture.recentAttempts[i];
    assert.equal(row.querySelector(".dashboard-statement")?.textContent, a.statement);
    assert.equal(row.querySelector(".dashboard-taxonomy")?.textContent, a.disciplineName + (a.topicName ? ` · ${a.topicName}` : ""));
    assert.equal(row.querySelector(".dashboard-result")?.textContent, a.result);
    assert.match(row.textContent ?? "", new RegExp(`Certeza: ${a.confidence}`));
    assert.ok(row.textContent?.includes(`Alternativa: ${a.selectedOption || "—"}`));
  }
  assert.ok(rows[0].querySelector(".dashboard-result-success"));
  assert.ok(rows[1].querySelector(".dashboard-result-warning"));
  assert.ok(rows[2].querySelector(".dashboard-result-warning"));
  assert.ok(rows[3].querySelector(".dashboard-result-error"));
  assert.ok(rows[4].querySelector(".dashboard-result-neutral"));
});

test("atividade sem enunciado usa identificação disponível e sem assunto não inventa taxonomia", () => {
  const data = structuredClone(fixture);
  data.recentAttempts = [{ ...data.recentAttempts[0], statement: undefined, topicName: null, result: "ACERTO" }];
  const d = render(data);
  assert.equal(d.querySelector(".dashboard-statement")?.textContent, "Questão #10");
  assert.equal(d.querySelector(".dashboard-taxonomy")?.textContent, "Língua Portuguesa");
  assert.ok(d.querySelector(".dashboard-result-success"));
});

test("todos os nove recursos do Dashboard conservam links nativos sem handlers", () => {
  const d = render();
  const hrefs = [...d.querySelectorAll("a")].map(x => x.getAttribute("href"));
  assert.deepEqual(hrefs, ["/practice", "/mock-exams", "/practice?quantity=20", "/history", "/review", "/bank", "/questions/new", "/import", "/notebook"]);
  assert.equal(d.querySelectorAll('a[data-variant="default"]').length, 1);
  assert.equal(d.querySelectorAll('[data-slot="card"], [data-slot="badge"]').length, 0);
});

test("zeros são dados; ausência de tentativas/assuntos/revisão tem estados específicos", () => {
  const d = render(emptyDashboard);
  assert.equal(d.querySelector('[aria-busy="true"]'), null);
  assert.equal(metric(d, "Questões no banco")?.querySelector(".dashboard-metric-value")?.textContent, "0");
  const text = d.body.textContent ?? "";
  for (const value of ["Nenhuma tentativa considerada hoje", "Nenhuma questão não anulada", "Nenhuma tentativa registrada", "Nenhuma questão na revisão no momento", "Ainda não há recomendação por assunto", "Disponível após 5 respostas"]) assert.ok(text.includes(value), value);
  assert.equal(metric(d, "Acerto bruto hoje")?.querySelector(".dashboard-metric-value")?.textContent, "0%");
  const noToday = render(dashboardScenarios.noToday.data);
  assert.equal(noToday.querySelectorAll(".dashboard-activity-list li").length, 5);
  assert.deepEqual([...noToday.querySelectorAll(".dashboard-history-metrics dd")].map(x => x.textContent), ["240", "79%", "64%"]);
});

test("today opcional não se transforma em histórico nem em métricas calculadas", () => {
  const d = render(dashboardScenarios.optional.data);
  assert.equal(metric(d, "Acerto bruto hoje")?.querySelector(".dashboard-metric-value")?.textContent, "—");
  assert.match(metric(d, "Domínio ponderado hoje")?.textContent ?? "", /Detalhamento de hoje indisponível/);
  assert.equal(metric(d, "Respondidas hoje")?.querySelector(".dashboard-metric-value")?.textContent, "12");
});

test("carregamento e erro não apresentam fixtures ou zeros como dados carregados", () => {
  const loading = render(null);
  assert.ok(loading.querySelector('[aria-busy="true"]'));
  assert.match(loading.querySelector('[role="status"]')?.textContent ?? "", /Carregando/);
  assert.equal(loading.querySelectorAll("dt").length, 0);
  const error = render(null, "Falha da API — tente mais tarde.");
  assert.match(error.querySelector('[role="alert"]')?.textContent ?? "", /Falha da API/);
  assert.equal(error.querySelector('[aria-busy="true"]'), null);
  assert.equal(error.querySelectorAll("dt").length, 0);
});

test("valores e textos longos preservam conteúdo completo sem badges ou truncamento", () => {
  const d = render(worstDashboard);
  assert.equal(d.querySelector(".dashboard-statement")?.textContent, longStatement);
  assert.equal(metric(d, "Respondidas hoje")?.querySelector(".dashboard-metric-value")?.textContent, "1.234.567");
  assert.equal(metric(d, "Questões no banco")?.querySelector(".dashboard-metric-value")?.textContent, "1.234.567");
  assert.equal(d.querySelector(".dashboard-history-metrics dd")?.textContent, "9.876.543");
  assert.match(d.querySelector(".dashboard-review-count")?.textContent ?? "", /1.048.576/);
  const data = structuredClone(fixture);
  data.recentAttempts[0].statement = '<script>alert(1)</script> & **literal**\n  fim';
  const escaped = render(data);
  assert.equal(escaped.querySelector("script"), null);
  assert.equal(escaped.querySelector(".dashboard-statement")?.textContent, data.recentAttempts[0].statement);
});

test("recomendações usam os objetos retornados sem nova prioridade ou filtros", () => {
  const d = render();
  const topics = [...d.querySelectorAll(".dashboard-topic")];
  assert.match(topics[0].textContent ?? "", /Regência verbal.*36% de domínio · 10 respostas/);
  assert.match(topics[1].textContent ?? "", /Concordância verbal.*86% de domínio · 20 respostas/);
  assert.equal(render({ ...fixture, needsReview: 1 }).querySelector(".dashboard-review-count")?.textContent, "1 questão na revisão");
  const s = readFileSync("components/dashboard/dashboard.tsx", "utf8");
  assert.doesNotMatch(s, /\.sort\(|\.slice\(|Math\.|calculateMetrics|\.reduce\(|router\.|next\/link|onClick=|Progress|Skeleton|animate-/);
  assert.match(s, /fetch\("\/api\/dashboard", \{ cache: "no-store" \}\)/);
});

test("CSS compilado usa os tokens do tema, containers flexíveis, nomes completos e nenhum movimento novo", async () => {
  const source = readFileSync("app/globals.css", "utf8").split("/* Dashboard composition.")[1];
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b|transition|animation|line-clamp|text-overflow|height:\s*\d.*dashboard-statement/);
  const css = (await compiledDesignCss()).css;
  assert.match(css, /container: dashboard \/ inline-size/);
  assert.match(css, /@container dashboard \(min-width: 54rem\)/);
  assert.match(css, /\.dashboard-statement[^}]*white-space: pre-wrap/);
  assert.match(css, /\.dashboard :is\(h2, h3, p, dt, dd, a\)[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.dashboard-result-success[^}]*color: var\(--success\)/);
});

for (const dark of [false, true]) {
  test(`contraste do Dashboard ${dark ? "escuro" : "claro"}: texto, links, resultados e erro`, () => {
    const t = themeTokens(dark);
    for (const [fg, bg] of [["foreground", "background"], ["muted-foreground", "background"], ["primary", "background"], ["success", "background"], ["warning", "background"], ["error", "background"], ["error", "error-bg"]]) {
      assert.ok(contrast(t[fg], t[bg]) >= 4.5, `${fg}/${bg}`);
    }
    for (const bg of ["background", "error-bg"]) assert.ok(contrast(t.ring, t[bg]) >= 3, `focus/${bg}`);
  });
}
