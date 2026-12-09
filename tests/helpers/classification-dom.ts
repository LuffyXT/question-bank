import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {act,createElement as h} from 'react';
import type {Root} from 'react-dom/client';
import type {Discipline} from '../../lib/types';
import {installShellDom} from './shell-dom.ts';
import {createUiLoader} from './ui-module.ts';
import {reviewRows,classificationDisciplines} from '../fixtures/classification.ts';
import type {ReviewRow} from '../fixtures/classification.ts';
export const classEnv=installShellDom(),classDocument=classEnv.document;
const extra=new Map<string,PropertyDescriptor|undefined>();for(const key of ['HTMLFormElement','HTMLOptionElement','Option','HTMLButtonElement','HTMLTextAreaElement']){extra.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(classEnv.window,key)});}
const cleanup=classEnv.cleanup;classEnv.cleanup=()=>{for(const[k,d]of extra){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}cleanup();};
const originalFetch=globalThis.fetch,notices:string[]=[];
const load=createUiLoader({'./classification-review.css':{},'next/navigation':{usePathname:()=>'/classify',useSearchParams:()=>new URLSearchParams()},'next-themes':{useTheme:()=>({theme:'light',setTheme:(t:string)=>classDocument.documentElement.classList.toggle('dark',t==='dark')})},'@/hooks/use-webmcp-tools':{useWebMcpTools:()=>{}},sonner:{toast:{success:(s:string)=>notices.push(s),error:(s:string)=>notices.push(s),info:(s:string)=>notices.push(s),warning:(s:string)=>notices.push(s)}}});
const {ClassificationReview}=load<typeof import('../../components/classify/classification-review')>('components/classify/classification-review.tsx');const {AppShell}=load<typeof import('../../components/shell/app-shell')>('components/shell/app-shell.tsx');const {invalidateMeta}=load<typeof import('../../lib/client-meta')>('lib/client-meta.ts');
const require=createRequire(import.meta.url),{createRoot}=require('react-dom/client') as typeof import('react-dom/client');let root:Root|undefined;const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const n=classDocument.querySelector<T>(selector);assert.ok(n,selector);return n;}
export async function click(n:HTMLElement){await act(async()=>{n.click();await pause();});}
export async function button(text:string,within:Pick<HTMLElement,'querySelectorAll'>=classDocument){const n=[...within.querySelectorAll<HTMLButtonElement>('button')].find(n=>n.textContent?.trim()===text);assert.ok(n,text);await click(n);}
export async function key(n:HTMLElement,key:string){await act(async()=>{n.dispatchEvent(new classEnv.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(selector:string,value:string){await key(el(selector),'ArrowDown');const n=[...classDocument.querySelectorAll<HTMLElement>('[role=option]')].find(n=>n.textContent===value);assert.ok(n,value);await key(n,'Enter');}
export async function input(selector:string,value:string){await act(async()=>{const n=el<HTMLInputElement>(selector);Object.getOwnPropertyDescriptor(classEnv.window.HTMLInputElement.prototype,'value')!.set!.call(n,value);n.dispatchEvent(new classEnv.window.Event('input',{bubbles:true}));await pause();});}
export async function submit(){await act(async()=>{el('form').dispatchEvent(new classEnv.window.Event('submit',{bubbles:true,cancelable:true}));await pause();});}
export async function closeClassification(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});invalidateMeta();globalThis.fetch=originalFetch;}
export type ClassOptions={componentPath?:string;shell?:boolean;rows?:ReviewRow[];disciplines?:Discipline[];holdLoad?:boolean;holdPatch?:boolean;holdCreate?:boolean;queueError?:boolean;metaError?:boolean;patchError?:string;createError?:string;reclassified?:ReviewRow[];updated?:number;emptySuccessPayload?:boolean};
type Body=Record<string,unknown>&{ids:number[]};
export async function mountClassification(options:ClassOptions={}){
 await closeClassification();classEnv.resize(1440);classDocument.documentElement.classList.remove('dark');notices.length=0;
 let rows=structuredClone(options.rows??reviewRows);const disciplines=structuredClone(options.disciplines??classificationDisciplines),requests:Array<{url:string;method:string;body?:Body}>=[],releases=new Map<string,()=>void>();const hold=(name:string)=>new Promise<void>(resolve=>releases.set(name,resolve));
 globalThis.fetch=(async(url:string,init?:RequestInit)=>{
  const method=init?.method??'GET',body=typeof init?.body==='string'?JSON.parse(init.body):undefined;requests.push({url,method,body});
  if(url==='/api/classifications'&&method==='GET'){if(options.holdLoad)await hold('load');return options.queueError?Response.json({error:'Fila local indisponível — causa preservada'},{status:503}):Response.json({questions:rows});}
  if(url==='/api/meta'&&method==='GET')return options.metaError?Response.json({error:'Metadados de classificação indisponíveis'},{status:503}):Response.json({disciplines});
  if(url==='/api/classifications'&&method==='PATCH'){
   if(options.holdPatch)await hold('patch');if(options.patchError)return Response.json({error:options.patchError},{status:422});if(options.emptySuccessPayload)return Response.json({});
   if(body.action==='confirm')rows=rows.filter(r=>!body.ids.includes(r.id)||r.classificationMethod==='Manual');
   else if(body.action==='update-one'||body.action==='batch-apply')rows=rows.filter(r=>!body.ids.includes(r.id));
   else if(body.action==='reclassify-automatic')rows=structuredClone(options.reclassified??rows);
   else throw new Error('Unexpected classification action');
   return Response.json({ok:true,questions:rows,...(options.updated!=null?{updated:options.updated}: {})});
  }
  if(url==='/api/meta'&&method==='POST'){
   if(options.holdCreate)await hold('create');if(options.createError)return Response.json({error:options.createError},{status:409});const discipline={id:999,name:body.name,slug:'disciplina-local'};disciplines.push(discipline);return Response.json({discipline},{status:201});
  }
  throw new Error(`Unexpected offline request: ${method} ${url}`);
 }) as typeof fetch;
 const Component=options.componentPath?load<typeof import('../../components/classify/classification-review')>(options.componentPath).ClassificationReview:ClassificationReview;
 root=createRoot(el('#test-root'));await act(async()=>{root!.render(options.shell?h(AppShell,null,h(Component)):h(Component));await pause();});
 return {requests,notices,rows:()=>rows,mutations:()=>requests.filter(r=>r.method!=='GET'),async release(name:string){await act(async()=>{releases.get(name)?.();await pause();});}};
}
