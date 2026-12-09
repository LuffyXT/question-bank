import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { act, createElement as h } from "react";
import type { Root } from "react-dom/client";
import type { MetaCatalog, Question } from "../../lib/types";
import { classifyAttempt } from "../../lib/attempt-result.ts";
import { installShellDom } from "./shell-dom.ts";
import { createUiLoader } from "./ui-module.ts";
import { solverCatalog, solverQuestion } from "../fixtures/solver.ts";
import { matchesSearch, searchHaystack, searchTerms } from "../../lib/settings-search.ts";

// Isolated local driver: only fetch/host APIs are substituted. React, Radix,
// reading store, filters, session handlers and content components are real.
export const solverEnv = installShellDom();
const extraGlobals = new Map<string, PropertyDescriptor | undefined>();
for (const name of ["HTMLFormElement", "HTMLOptionElement", "Option", "HTMLButtonElement", "HTMLTextAreaElement"]) {
  extraGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: Reflect.get(solverEnv.window, name) });
}
const cleanup = solverEnv.cleanup;
solverEnv.cleanup = () => {
  for (const [name, descriptor] of extraGlobals) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); }
  cleanup();
};
const require = createRequire(import.meta.url);
const { createRoot } = require("react-dom/client") as typeof import("react-dom/client");
const originalFetch = globalThis.fetch;
let params = new URLSearchParams("quantity=1");
const notices: string[] = [];
const load = createUiLoader({
  "next/navigation": { usePathname: () => "/practice", useSearchParams: () => params },
  "next-themes": { useTheme: () => ({ theme: "light", setTheme: () => {} }) },
  "@/hooks/use-webmcp-tools": { useWebMcpTools: () => {} },
  sonner: { toast: { warning: (v: string) => notices.push(v), error: (v: string) => notices.push(v), success: (v: string) => notices.push(v) } },
});
export const { readingPreferencesStore } = load<typeof import("../../lib/reading-preferences.ts")>("lib/reading-preferences.ts");
const { invalidateMeta } = load<typeof import("../../lib/client-meta.ts")>("lib/client-meta.ts");
const { QuestionSolver } = load<typeof import("../../components/practice/question-solver.tsx")>("components/practice/question-solver.tsx");
const { AppShell } = load<typeof import("../../components/shell/app-shell.tsx")>("components/shell/app-shell.tsx");
const pause = () => new Promise(resolve => setTimeout(resolve, 15));
let root: Root | undefined;
export async function closeSolver() {
  if (root) await act(async () => { root!.unmount(); root = undefined; await pause(); });
  globalThis.fetch = originalFetch;
  invalidateMeta();
}
export const solverDocument = solverEnv.document;
export function solverElement<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = solverDocument.querySelector<T>(selector); assert.ok(element, selector); return element;
}
export async function clickElement(element: HTMLElement) { await act(async () => { element.click(); await pause(); }); }
export async function clickText(text: string) {
  const button = [...solverDocument.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent?.trim()===text);
  assert.ok(button, text); await clickElement(button);
}
export async function keyElement(element: HTMLElement, key: string) {
  await act(async () => { element.dispatchEvent(new solverEnv.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); await pause(); });
}
export async function selectValue(label: string, text: string) {
  await keyElement(solverElement(`[role="combobox"][aria-label="${label}"]`), "ArrowDown");
  const option = [...solverDocument.querySelectorAll<HTMLElement>('[role="option"]')].find(x => x.textContent===text);
  assert.ok(option, text); await keyElement(option, "Enter");
}
export async function setInput(selector: string, value: string) {
  const input = solverElement<HTMLInputElement>(selector);
  await act(async () => { Object.getOwnPropertyDescriptor(solverEnv.window.HTMLInputElement.prototype,"value")!.set!.call(input,value); input.dispatchEvent(new solverEnv.window.Event("input",{bubbles:true})); await pause(); });
}
export async function checkLabel(text: string) {
  const label = [...solverDocument.querySelectorAll("label")].find(x=>x.textContent?.trim()===text);
  assert.ok(label, text);
  let details=label.closest("details"); while(details){details.open=true;details=details.parentElement?.closest("details")??null;}
  await clickElement(label.querySelector<HTMLElement>('[role="checkbox"],input')!);
}
export async function answerOption(label: string, within?: Element) { await clickElement((within ?? solverDocument).querySelector<HTMLElement>(`[role="radiogroup"][aria-label="Alternativas"] [role="radio"][value="${label}"]`)!); }
export async function certainty(value: string, within?: Element) { await clickElement((within ?? solverDocument).querySelector<HTMLElement>(`[role="radiogroup"][aria-label="Grau de certeza"] [role="radio"][value="${value}"]`)!); }
export type SolverOptions = { query?: string; count?: number; question?: Question; catalog?: MetaCatalog; shell?: boolean; metaError?: boolean; countError?: boolean; loadError?: boolean; empty?: boolean; answerError?: boolean; holdAnswer?: boolean; holdQuestion?: boolean; specialResult?: string; deleteError?: boolean };
export async function mountSolver(options: SolverOptions = {}) {
  await closeSolver();
  params = new URLSearchParams(options.query ?? "quantity=1");
  solverEnv.resize(1440); notices.length = 0;
  readingPreferencesStore.reset();
  const questions = [options.question ?? solverQuestion, { ...(options.question ?? solverQuestion), id: 402 }];
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  let releaseAnswer: (() => void) | undefined;
  let releaseQuestion: (() => void) | undefined;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    if(url==="/api/meta") return options.metaError ? Response.json({error:"Falha de catálogo local"},{status:503}) : Response.json(options.catalog ?? solverCatalog);
    if(url.startsWith("/api/questions?")) {
      const p=new URL(url,"https://solver.test").searchParams;
      // Busca "q": mesma regra do servidor (sem acentos/maiúsculas, todos os termos; "#id" procura o ID).
      const terms=searchTerms(p.get("q")||"");
      const found=(q:Question)=>matchesSearch(searchHaystack([q.statement,q.baseTextTitle,q.baseTextContent]),terms.filter(t=>!t.startsWith("#")))&&terms.filter(t=>t.startsWith("#")).every(t=>t===`#${q.id}`);
      const pool=terms.length?questions.filter(found):questions;
      if(p.has("count"))return options.countError ? Response.json({error:"Falha de contagem local"},{status:503}) : Response.json({total:terms.length?pool.length:options.count ?? 20});
      if(p.has("session"))return Response.json({ids:pool.slice(0,Number(p.get("quantity"))).map(q=>q.id)});
      if(options.holdQuestion)await new Promise<void>(resolve=>{releaseQuestion=resolve;});
      if(options.loadError)return Response.json({error:"Falha ao carregar questão local"},{status:503});
      const exclude=(p.get("exclude")||"").split(",").map(Number);
      const eligible=pool.filter(q=>!exclude.includes(q.id));
      return Response.json(p.has("batch")?{questions:options.empty?[]:eligible.slice(0,Number(p.get("pageSize")))}:{question:options.empty?null:eligible[0]??null});
    }
    if(url==="/api/attempts") {
      if(options.holdAnswer)await new Promise<void>(resolve=>{releaseAnswer=resolve;});
      if(options.answerError)return Response.json({error:"Falha de gravação local"},{status:503});
      const body=JSON.parse(String(init?.body));
      const question=questions.find(q=>q.id===body.questionId)!;
      const classified=classifyAttempt(body.selectedOption,question.answerKey,body.confidence);
      return Response.json({attempt:{selectedOption:body.selectedOption,confidence:body.confidence,result:options.specialResult??classified.result,isCorrect:classified.isCorrect===null?null:Boolean(classified.isCorrect)},answerKey:question.answerKey,comment:question.comment,commentOrigin:question.commentOrigin,commentReviewStatus:question.commentReviewStatus});
    }
    if(/^\/api\/questions\/\d+\?impact=1$/.test(url))return Response.json({impact:{name:questions.find(q=>q.id===Number(url.match(/\d+/)![0]))?.statement??"",requiresPermanent:false,dependencies:[]}});
    if(/^\/api\/questions\/\d+$/.test(url)&&init?.method==="DELETE"){
      if(options.deleteError)return Response.json({error:"Falha local ao excluir questão"},{status:503});
      const index=questions.findIndex(q=>q.id===Number(url.split("/").at(-1)));if(index>=0)questions.splice(index,1);return Response.json({ok:true});
    }
    throw new Error(`Unexpected request in offline fixture: ${url}`);
  }) as typeof fetch;
  root=createRoot(solverElement("#test-root"));
  await act(async()=>{root!.render(options.shell ? h(AppShell,null,h(QuestionSolver)) : h(QuestionSolver));await pause();});
  const counts=()=>requests.filter(r=>r.url.includes("count=1"));
  return {requests, counts, notices, async releaseAnswer(){await act(async()=>{releaseAnswer?.();await pause();});},async releaseQuestion(){await act(async()=>{releaseQuestion?.();await pause();});}};
}
