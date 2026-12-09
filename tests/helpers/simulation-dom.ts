import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { act, createElement as h } from 'react';
import type { Root } from 'react-dom/client';
import type { SimulationDetail, SimulationSummary } from '../../lib/types';
import { installShellDom } from './shell-dom.ts';
import { createUiLoader } from './ui-module.ts';
import { solverCatalog } from '../fixtures/solver.ts';
import { simulationFixture, finalSimulation, historyFixtures } from '../fixtures/simulations.ts';
export const simEnv=installShellDom();
const extra=new Map<string,PropertyDescriptor|undefined>();
for(const name of ['HTMLFormElement','HTMLOptionElement','Option','HTMLButtonElement','HTMLTextAreaElement']){
  extra.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
  Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:Reflect.get(simEnv.window,name)});
}
const cleanup=simEnv.cleanup;
simEnv.cleanup=()=>{ for(const [key,desc] of extra){if(desc)Object.defineProperty(globalThis,key,desc);else Reflect.deleteProperty(globalThis,key);} cleanup(); };
const require=createRequire(import.meta.url);
const {createRoot}=require('react-dom/client') as typeof import('react-dom/client');
const originalFetch=globalThis.fetch, originalNow=Date.now;
const originalInterval=simEnv.window.setInterval, originalClear=simEnv.window.clearInterval;
let tick=Date.parse('2026-10-16T10:02:00Z'), sequence=0;
const intervals=new Map<number,()=>void>();
const notices:string[]=[], redirects:string[]=[];
const proxy=new Proxy(simEnv.window,{get(target,key){if(key==='location')return {assign:(url:string)=>redirects.push(url)};return Reflect.get(target,key,target);}});
Object.defineProperty(globalThis,'window',{configurable:true,writable:true,value:proxy});
const load=createUiLoader({
  './simulations.css':{},
  'next/navigation':{usePathname:()=>'/mock-exams/71',useSearchParams:()=>new URLSearchParams()},
  'next-themes':{useTheme:()=>({theme:'light',setTheme:(theme:string)=>simEnv.document.documentElement.classList.toggle('dark',theme==='dark')})},
  '@/hooks/use-webmcp-tools':{useWebMcpTools:()=>{}},
  sonner:{toast:{success:(s:string)=>notices.push(s),warning:(s:string)=>notices.push(s),error:(s:string)=>notices.push(s)}},
});
const {SimulationBuilder}=load<typeof import('../../components/mock-exams/simulation-builder')>('components/mock-exams/simulation-builder.tsx');
const {SimulationRunner}=load<typeof import('../../components/mock-exams/simulation-runner')>('components/mock-exams/simulation-runner.tsx');
const {SimulationHistory}=load<typeof import('../../components/mock-exams/simulation-history')>('components/mock-exams/simulation-history.tsx');
const {AppShell}=load<typeof import('../../components/shell/app-shell')>('components/shell/app-shell.tsx');
export const {readingPreferencesStore}=load<typeof import('../../lib/reading-preferences.ts')>('lib/reading-preferences.ts');
const {invalidateMeta}=load<typeof import('../../lib/client-meta.ts')>('lib/client-meta.ts');
export const simDocument=simEnv.document;
const pause=()=>new Promise(resolve=>setTimeout(resolve,15));
let root:Root|undefined;
export async function closeSimulation(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});globalThis.fetch=originalFetch;Date.now=originalNow;simEnv.window.setInterval=originalInterval;simEnv.window.clearInterval=originalClear;intervals.clear();invalidateMeta();}
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const node=simDocument.querySelector<T>(selector);assert.ok(node,selector);return node;}
export async function click(node:HTMLElement){await act(async()=>{node.click();await pause();});}
export async function button(text:string){const node=[...simDocument.querySelectorAll<HTMLButtonElement>('button')].find(x=>x.textContent?.trim()===text);assert.ok(node,text);await click(node);}
export async function key(node:HTMLElement,value:string){await act(async()=>{node.dispatchEvent(new simEnv.window.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));await pause();});}
export async function select(label:string,text:string){await key(el(`[role=combobox][aria-label="${label}"]`),'ArrowDown');const option=[...simDocument.querySelectorAll<HTMLElement>('[role=option]')].find(x=>x.textContent===text);assert.ok(option,text);await key(option,'Enter');}
export async function input(selector:string,value:string){await act(async()=>{const node=el<HTMLInputElement>(selector);Object.getOwnPropertyDescriptor(simEnv.window.HTMLInputElement.prototype,'value')!.set!.call(node,value);node.dispatchEvent(new simEnv.window.Event('input',{bubbles:true}));await pause();});}
export async function check(text:string){const label=[...simDocument.querySelectorAll('label')].find(x=>x.textContent?.trim()===text);assert.ok(label,text);let details=label.closest('details');while(details){details.open=true;details=details.parentElement?.closest('details')??null;}await click(label.querySelector<HTMLElement>('[role=checkbox],input')!);}
export async function answer(value:string){await click(el(`[aria-label="Alternativas do simulado"] [role=radio][value="${value}"]`));}
export async function advance(seconds:number){await act(async()=>{tick+=seconds*1000;for(const callback of [...intervals.values()])callback();await pause();});}
export type SimulationOptions={view?:'builder'|'runner'|'history';simulation?:SimulationDetail;history?:SimulationSummary[];shell?:boolean;empty?:boolean;loadError?:boolean;metaError?:boolean;answerError?:boolean;finishError?:boolean;createError?:boolean;insufficient?:boolean;holdCreate?:boolean;holdAnswer?:boolean;holdFinish?:boolean;holdLoad?:boolean;now?:string};
export async function mountSimulation(options:SimulationOptions={}){
  await closeSimulation();simEnv.resize(1440);simDocument.documentElement.classList.remove('dark');notices.length=0;redirects.length=0;readingPreferencesStore.reset();
  tick=Date.parse(options.now??'2026-10-16T10:02:00Z');Date.now=()=>tick;
  simEnv.window.setInterval=((callback:()=>void)=>{const id=++sequence;intervals.set(id,callback);return id;}) as typeof simEnv.window.setInterval;
  simEnv.window.clearInterval=(id)=>{intervals.delete(Number(id));};
  const requests:Array<{url:string;init?:RequestInit;body?:Record<string,unknown>}>=[];
  let store=structuredClone(options.simulation??simulationFixture), history=structuredClone(options.history??historyFixtures);
  const releases=new Map<string,()=>void>();
  const hold=async(name:string)=>new Promise<void>(resolve=>releases.set(name,resolve));
  globalThis.fetch=(async(url:string,init?:RequestInit)=>{
    const body=init?.body?JSON.parse(String(init.body)):undefined;requests.push({url,init,body});
    if(url==='/api/meta')return options.metaError?Response.json({error:'Catálogo local indisponível'},{status:503}):Response.json(solverCatalog);
    if(url.startsWith('/api/simulations?')){
      if(options.holdLoad)await hold('load');if(options.loadError)return Response.json({error:'Histórico local indisponível'},{status:503});
      const p=new URL(url,'https://fixture.test').searchParams;return Response.json({simulations:options.empty?[]:history.slice(Number(p.get('offset')??0),Number(p.get('offset')??0)+Number(p.get('limit')))});
    }
    if(url==='/api/simulations'&&init?.method==='POST'){
      if(options.holdCreate)await hold('create');if(options.createError)return Response.json({error:'Falha local ao criar'},{status:503});
      if(options.insufficient&&requests.filter(r=>r.init?.method==='POST').length===1)return Response.json({error:'Quantidade indisponível',available:3,insufficient:[{disciplineId:1,disciplineName:'Língua Portuguesa',quantity:10,available:3}]},{status:409});
      return Response.json({simulationId:71});
    }
    if(url.endsWith('?impact=1'))return Response.json({impact:{name:'Simulado local',dependencies:[{label:'Respostas',count:2,consequence:'Removidas apenas deste simulado'}]}});
    if(init?.method==='DELETE'){const id=Number(url.match(/simulations\/(\d+)/)![1]);history=history.filter(s=>s.id!==id);return Response.json({deleted:true});}
    if(url==='/api/simulations/71'){
      if(!init?.method){if(options.holdLoad)await hold('load');return options.loadError?Response.json({error:'Simulado local indisponível'},{status:404}):Response.json({simulation:store});}
      if(body.action==='answer'){
        if(options.holdAnswer)await hold('answer');if(options.answerError)return Response.json({error:'Falha local ao salvar'},{status:503});
        const q=store.questions.find(q=>q.simulationQuestionId===body.simulationQuestionId)!;q.selectedOption=body.selectedOption;q.confidence=body.confidence;q.answeredAt=new Date(tick).toISOString();
        return Response.json({answer:{selectedOption:q.selectedOption,confidence:q.confidence}});
      }
      if(body.action==='position'){store.currentPosition=body.position;return Response.json({saved:true});}
      if(body.action==='finish'){
        if(options.holdFinish)await hold('finish');if(options.finishError)return Response.json({error:'Falha local ao finalizar'},{status:503});
        store=structuredClone(finalSimulation);return Response.json({simulation:store});
      }
    }
    throw new Error(`Unexpected offline request: ${url}`);
  }) as typeof fetch;
  const view=options.view==='builder'?h(SimulationBuilder):options.view==='history'?h(SimulationHistory):h(SimulationRunner,{simulationId:71});
  root=createRoot(el('#test-root'));await act(async()=>{root!.render(options.shell?h(AppShell,null,view):view);await pause();});
  return {requests,notices,redirects,store:()=>store,intervals:()=>intervals.size,async release(name:string){await act(async()=>{releases.get(name)?.();await pause();});}};
}
