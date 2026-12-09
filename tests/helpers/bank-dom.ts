import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {act,createElement as h} from 'react';
import type {Root} from 'react-dom/client';
import type {MetaCatalog,Question} from '../../lib/types';
import {installShellDom} from './shell-dom.ts';
import {createUiLoader} from './ui-module.ts';
import {bankCatalog,bankQuestion,bankQuestions} from '../fixtures/bank.ts';
export const bankEnv=installShellDom();
const extra=new Map<string,PropertyDescriptor|undefined>();
for(const key of ['HTMLFormElement','HTMLOptionElement','Option','HTMLButtonElement','HTMLTextAreaElement']){extra.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(bankEnv.window,key)});}
const cleanup=bankEnv.cleanup;bankEnv.cleanup=()=>{for(const [key,desc] of extra){if(desc)Object.defineProperty(globalThis,key,desc);else Reflect.deleteProperty(globalThis,key);}cleanup();};
const require=createRequire(import.meta.url),{createRoot}=require('react-dom/client') as typeof import('react-dom/client');
const originalFetch=globalThis.fetch,originalConfirm=bankEnv.window.confirm;
const notices:string[]=[],confirmations:string[]=[];
const load=createUiLoader({'./question-bank.css':{},'next/navigation':{usePathname:()=>'/bank',useSearchParams:()=>new URLSearchParams()},'next-themes':{useTheme:()=>({theme:'light',setTheme:(t:string)=>bankEnv.document.documentElement.classList.toggle('dark',t==='dark')})},'@/hooks/use-webmcp-tools':{useWebMcpTools:()=>{}},sonner:{toast:{info:(s:string)=>notices.push(s),success:(s:string)=>notices.push(s),error:(s:string)=>notices.push(s),warning:(s:string)=>notices.push(s)}}});
const {QuestionBank}=load<typeof import('../../components/bank/question-bank')>('components/bank/question-bank.tsx'),{I18nProvider}=load<typeof import('../../components/providers/i18n-provider')>('components/providers/i18n-provider.tsx');
const {AppShell}=load<typeof import('../../components/shell/app-shell')>('components/shell/app-shell.tsx');
const {invalidateMeta}=load<typeof import('../../lib/client-meta')>('lib/client-meta.ts');
const pause=()=>new Promise(resolve=>setTimeout(resolve,15));let root:Root|undefined;
export const bankDocument=bankEnv.document;
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const node=bankDocument.querySelector<T>(selector);assert.ok(node,selector);return node;}
export async function click(node:HTMLElement){await act(async()=>{node.click();await pause();});}
export async function button(text:string){const node=[...bankDocument.querySelectorAll<HTMLButtonElement>('button')].find(n=>n.textContent?.trim()===text);assert.ok(node,text);await click(node);}
export async function key(node:HTMLElement,key:string){await act(async()=>{node.dispatchEvent(new bankEnv.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(label:string,value:string){await key(el(`[role=combobox][aria-label="${label}"]`),'ArrowDown');const option=[...bankDocument.querySelectorAll<HTMLElement>('[role=option]')].find(n=>n.textContent===value);assert.ok(option,value);await key(option,'Enter');}
export async function input(value:string){await act(async()=>{const node=el<HTMLInputElement>('[aria-label="Pesquisar questões"]');Object.getOwnPropertyDescriptor(bankEnv.window.HTMLInputElement.prototype,'value')!.set!.call(node,value);node.dispatchEvent(new bankEnv.window.Event('input',{bubbles:true}));await pause();});}
export async function submit(){await act(async()=>{el('form').dispatchEvent(new bankEnv.window.Event('submit',{bubbles:true,cancelable:true}));await pause();});}
export async function check(text:string){const label=[...bankDocument.querySelectorAll('label')].find(n=>n.textContent?.trim()===text);assert.ok(label,text);let p=label.closest('details');while(p){p.open=true;p=p.parentElement?.closest('details')??null;}await click(label);}
export async function rowSelect(id:number){await click(el(`[aria-label="Selecionar questão ${id}"]`));}
export async function closeBank(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});invalidateMeta();globalThis.fetch=originalFetch;bankEnv.window.confirm=originalConfirm;}
export type BankOptions={locale?:'en'|'pt-BR';componentPath?:string;shell?:boolean;questions?:Question[];count?:number;total?:number;catalog?:MetaCatalog;metaError?:boolean;listError?:boolean;detailError?:boolean;holdMeta?:boolean;holdList?:boolean;holdBulk?:boolean;holdImpact?:boolean;holdDelete?:boolean;dependencies?:boolean;impactError?:boolean;deleteError?:boolean;bulkFailures?:Array<{id:number;reason:string}>;bulkError?:boolean;duplicateError?:boolean;mediaError?:boolean;reviewError?:boolean;confirm?:boolean};
export async function mountBank(options:BankOptions={}){
 await closeBank();bankEnv.resize(1440);bankDocument.documentElement.classList.remove('dark');notices.length=0;confirmations.length=0;
 let records=structuredClone(options.questions??bankQuestions(options.count??52));const requests:Array<{url:string;init?:RequestInit;body?:Record<string,unknown>}>=[],releases=new Map<string,()=>void>(),pending:Array<(r:Response)=>void>=[];
 const hold=(name:string)=>new Promise<void>(resolve=>releases.set(name,resolve));
 const list=(url:string)=>{const p=new URL(url,'https://bank.test').searchParams,start=(Number(p.get('page'))-1)*25;return {questions:records.slice(start,start+25),total:options.total??records.length};};
 bankEnv.window.confirm=(message)=>{confirmations.push(String(message));return options.confirm??true;};
 globalThis.fetch=(async(url:string,init?:RequestInit)=>{
  const body=typeof init?.body==='string'?JSON.parse(init.body):undefined;requests.push({url,init,body});
  if(url==='/api/meta'){if(options.holdMeta)await hold('meta');return options.metaError?Response.json({error:'Falha local de metadados'},{status:503}):Response.json(options.catalog??bankCatalog);}
  if(url.startsWith('/api/questions?')){if(options.holdList)return await new Promise<Response>(resolve=>pending.push(resolve));return options.listError?Response.json({error:'Falha local de questões'},{status:503}):Response.json(list(url));}
  if(url==='/api/questions/bulk'){
   if(options.holdBulk)await hold('bulk');if(options.bulkError)return Response.json({error:'Lote local indisponível'},{status:503});
   const ids=body.ids as number[],failures=options.bulkFailures??[];const results=ids.map(id=>({id,ok:!failures.some(f=>f.id===id),reason:failures.find(f=>f.id===id)?.reason}));
   if(body.action==='delete')records=records.filter(q=>!ids.includes(q.id)||failures.some(f=>f.id===q.id));return Response.json({affected:results.filter(r=>r.ok).length,results});
  }
  if(url.endsWith('?impact=1')){
   if(options.holdImpact)await hold('impact');return options.impactError?Response.json({error:'Impacto local indisponível'},{status:503}):Response.json({impact:{name:'Questão local',requiresPermanent:Boolean(options.dependencies),dependencies:options.dependencies?[{label:'Tentativas',count:7,consequence:'Serão excluídas do Histórico e das estatísticas.'},{label:'Vínculos de simulado',count:2,consequence:'Resultados serão recalculados.'}]:[]}});
  }
  if(url.startsWith('/api/questions/')&&init?.method==='DELETE'){
   if(options.holdDelete)await hold('delete');if(options.deleteError)return Response.json({error:'Falha local ao excluir'},{status:503});records=records.filter(q=>q.id!==Number(url.match(/questions\/(\d+)/)![1]));return Response.json({deleted:true});
  }
  if(url.startsWith('/api/questions/'))return options.detailError?Response.json({error:'Detalhe local indisponível'},{status:404}):Response.json({question:records.find(q=>q.id===Number(url.split('/').at(-1)))??bankQuestion});
  if(url==='/api/questions'&&init?.method==='POST'){
   if(options.duplicateError)return Response.json({error:'Falha local de duplicação'},{status:503});records.push({...bankQuestion,id:900});return Response.json({question:{id:900}});
  }
  if(url.startsWith('/api/media/'))return new Response(new Blob(['local fixture'],{type:'image/png'}));
  if(url==='/api/media')return options.mediaError?Response.json({error:'Falha local de mídia'},{status:503}):Response.json({media:{id:999}});
  if(url==='/api/review')return options.reviewError?Response.json({error:'Falha local de revisão'},{status:503}):Response.json({marked:body.marked});
  throw new Error(`Unexpected offline request: ${url}`);
 }) as typeof fetch;
 const Component=options.componentPath?load<typeof import('../../components/bank/question-bank')>(options.componentPath).QuestionBank:QuestionBank;
 root=createRoot(el('#test-root'));await act(async()=>{const tree=options.shell?h(AppShell,null,h(Component)):h(Component);root!.render(options.locale?h(I18nProvider,{initialLocale:options.locale,children:tree}):tree);await pause();});
 return {requests,notices,confirmations,records:()=>records,lists:()=>requests.filter(r=>r.url.startsWith('/api/questions?')),async release(name:string){await act(async()=>{releases.get(name)?.();await pause();});},async releaseList(index:number,payload?:{questions:Question[];total:number},error?:string){await act(async()=>{pending[index](error?Response.json({error},{status:503}):Response.json(payload??list(requests.filter(r=>r.url.startsWith('/api/questions?'))[index].url)));await pause();});},setRecords(next:Question[]){records=structuredClone(next);}};
}
