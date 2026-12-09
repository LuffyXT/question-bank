import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {act,createElement as h} from 'react';
import type {Root} from 'react-dom/client';
import type {MetaCatalog,Question,QuestionOption} from '../../lib/types';
import {installShellDom} from './shell-dom.ts';
import {createUiLoader} from './ui-module.ts';
import {formCatalog,formQuestion} from '../fixtures/question-form.ts';
export const formEnv=installShellDom();
const extra=new Map<string,PropertyDescriptor|undefined>();
for(const key of ['HTMLFormElement','HTMLOptionElement','Option','HTMLButtonElement','HTMLTextAreaElement']){extra.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(formEnv.window,key)});}
const originalWindow=globalThis.window,originalFetch=globalThis.fetch,originalConfirm=formEnv.window.confirm;
const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
const notices:string[]=[],confirmations:string[]=[],destinations:string[]=[];
const load=createUiLoader({'./question-form.css':{},'next/navigation':{usePathname:()=>'/questions/new',useSearchParams:()=>new URLSearchParams()},'next-themes':{useTheme:()=>({theme:'light',setTheme:(t:string)=>formEnv.document.documentElement.classList.toggle('dark',t==='dark')})},'@/hooks/use-webmcp-tools':{useWebMcpTools:()=>{}},sonner:{toast:{info:(s:string)=>notices.push(s),success:(s:string)=>notices.push(s),error:(s:string)=>notices.push(s),warning:(s:string)=>notices.push(s)}}});
const {QuestionForm}=load<typeof import('../../components/questions/question-form')>('components/questions/question-form.tsx');
const {AppShell}=load<typeof import('../../components/shell/app-shell')>('components/shell/app-shell.tsx');
const {invalidateMeta}=load<typeof import('../../lib/client-meta')>('lib/client-meta.ts');
const require=createRequire(import.meta.url),{createRoot}=require('react-dom/client') as typeof import('react-dom/client');
const pause=()=>new Promise(resolve=>setTimeout(resolve,15));let root:Root|undefined;
export const formDocument=formEnv.document;
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const n=formDocument.querySelector<T>(selector);assert.ok(n,selector);return n;}
export async function click(node:HTMLElement){await act(async()=>{node.click();await pause();});}
export async function button(text:string){const n=[...formDocument.querySelectorAll<HTMLButtonElement>('button')].find(n=>n.textContent?.trim()===text);assert.ok(n,text);await click(n);}
export async function key(node:HTMLElement,key:string){await act(async()=>{node.dispatchEvent(new formEnv.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(selector:string,value:string){await key(el(selector),'ArrowDown');const n=[...formDocument.querySelectorAll<HTMLElement>('[role=option]')].find(n=>n.textContent===value);assert.ok(n,value);await key(n,'Enter');}
export async function input(selector:string,value:string){await act(async()=>{const n=el<HTMLInputElement|HTMLTextAreaElement>(selector),proto=n.tagName==='TEXTAREA'?formEnv.window.HTMLTextAreaElement.prototype:formEnv.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(n,value);n.dispatchEvent(new formEnv.window.Event('input',{bubbles:true}));await pause();});}
export async function submit(){await act(async()=>{el('form').dispatchEvent(new formEnv.window.Event('submit',{bubbles:true,cancelable:true}));await pause();});}
export async function files(owner:'question'|'baseText',names=['figura.png'],replace=false){await act(async()=>{const inputs=el(`section[aria-label="Imagens ${owner}"]`).querySelectorAll<HTMLInputElement>('input[type=file]');const node=replace?inputs[0]:inputs[inputs.length-1];Object.defineProperty(node,'files',{configurable:true,value:names.map(name=>new File(['local fixture'],name,{type:'image/png'}))});node.dispatchEvent(new formEnv.window.Event('change',{bubbles:true}));await pause();});}
export async function closeForm(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});invalidateMeta();globalThis.fetch=originalFetch;globalThis.window=originalWindow;formEnv.window.confirm=originalConfirm;URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;}
const cleanup=formEnv.cleanup;formEnv.cleanup=()=>{for(const[k,d]of extra){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}cleanup();};
export type FormOptions={edit?:boolean;question?:Question;catalog?:MetaCatalog;componentPath?:string;shell?:boolean;loadError?:'meta'|'base'|'question';holdLoad?:boolean;holdSave?:boolean;saveError?:string;missingId?:boolean;confirmOfficial?:boolean;confirm?:boolean;holdEntity?:boolean;entityError?:boolean;mediaFailAt?:number;mediaDeleteError?:boolean;baseId?:number;impact?:{dependencies:Array<{label:string;count:number;consequence:string}>;requiresPermanent:boolean};deleteError?:string;holdDelete?:boolean;recalculatedAttempts?:number};
export async function mountForm(options:FormOptions={}){
 await closeForm();formEnv.resize(1440);formDocument.documentElement.classList.remove('dark');notices.length=0;confirmations.length=0;destinations.length=0;
 const catalog=structuredClone(options.catalog??formCatalog),question=structuredClone(options.question??formQuestion),requests:Array<{url:string;method:string;body?:Record<string,unknown>&{options:QuestionOption[]};data?:FormData}>=[],releases=new Map<string,()=>void>();let mediaCount=0;
 const hold=(name:string)=>new Promise<void>(resolve=>releases.set(name,resolve));
 const media={question:structuredClone(question.images??[]),baseText:structuredClone(question.baseTextImages??[])};
 globalThis.window=new Proxy(originalWindow,{get(target,k){if(k==='location')return {assign:(s:string)=>destinations.push(s)};return Reflect.get(target,k,target);}});
 formEnv.window.confirm=(message)=>{confirmations.push(String(message));return options.confirm??true;};
 URL.createObjectURL=()=> 'blob:local-question-form-fixture';URL.revokeObjectURL=()=>{};
 globalThis.fetch=(async(url:string,init?:RequestInit)=>{
  const method=init?.method??'GET',body=typeof init?.body==='string'?JSON.parse(init.body):undefined,data=init?.body instanceof FormData?init.body:undefined;requests.push({url,method,body,data});
  if(url==='/api/meta?includeInactive=1'){if(options.holdLoad)await hold('load');if(options.loadError==='meta')return Response.json({error:'Catálogo local indisponível'},{status:503});return Response.json(catalog);}
  if(url==='/api/base-texts')return options.loadError==='base'?Response.json({error:'Textos-base indisponíveis'},{status:503}):Response.json({baseTexts:[{id:91,title:question.baseTextTitle,content:question.baseTextContent,questionCount:2},{id:92,title:'Outro texto compartilhado',content:'Outro conteúdo literal',questionCount:3}]});
  if(/^\/api\/questions\/\d+\?impact=1$/.test(url)&&method==='GET')return Response.json({impact:{name:question.statement,dependencies:[],requiresPermanent:false,...options.impact}});
  if(/^\/api\/questions\/\d+(\?permanent=1)?$/.test(url)&&method==='DELETE'){if(options.holdDelete)await hold('delete');if(options.deleteError)return Response.json({error:options.deleteError},{status:503});return Response.json({ok:true,id:question.id});}
  if(url.startsWith('/api/questions/')&&method==='GET')return options.loadError==='question'?Response.json({error:'Questão não encontrada'},{status:404}):Response.json({question});
  if(url==='/api/settings/entities'&&method==='POST'){
   if(options.holdEntity)await hold('entity');if(options.entityError)return Response.json({error:'Nome indisponível no catálogo local'},{status:422});
   const entity={id:999,name:body.name,kind:body.kind,parentId:body.parentId,disciplineId:body.parentId,active:true,normalizedName:body.name,sortOrder:0,relatedCount:0};
   const list={discipline:'disciplines',topic:'topics',subtopic:'subtopics',board:'boards',organization:'organizations',contest:'contests',role:'roles'}[body.kind as 'discipline'|'topic'|'subtopic'|'board'|'organization'|'contest'|'role'] as keyof MetaCatalog;
   (catalog[list] as Array<{id:number;name:string}>).push(entity);return Response.json({entity});
  }
  if((url==='/api/questions'||/^\/api\/questions\/\d+$/.test(url))&&(method==='POST'||method==='PATCH')){
   if(options.holdSave)await hold('save');if(options.saveError)return Response.json({error:options.saveError},{status:422});
   if(options.confirmOfficial&&!body.transcriptionCorrectionConfirmed)return Response.json({error:'Correção oficial não confirmada',message:'Confirmar correção de transcrição?',confirmationRequired:true},{status:409});
   return Response.json({recalculatedAttempts:options.recalculatedAttempts,question:options.missingId?{}:{id:options.edit?question.id:900,baseTextId:options.baseId??(body.baseTextId?Number(body.baseTextId):body.baseTextContent?93:null)}});
  }
  if(url.startsWith('/api/media?')){const owner=new URL(url,'https://offline.test').searchParams.get('owner') as keyof typeof media;return Response.json({images:media[owner]??[]});}
  if(url==='/api/media'&&method==='POST'){
   mediaCount++;if(mediaCount===options.mediaFailAt)return Response.json({error:'Falha local de envio'},{status:503});
   const owner=data!.get('owner') as keyof typeof media;media[owner].push({id:1000+mediaCount,altText:String(data!.get('altText')),originalName:(data!.get('file') as File).name,mimeType:'image/png',sizeBytes:12,sortOrder:media[owner].length});return Response.json({media:{id:1000+mediaCount}});
  }
  if(url==='/api/media/order'&&method==='POST'){const owner=body.owner as keyof typeof media;media[owner]=(body.ids as number[]).map(id=>media[owner].find(m=>m.id===id)!);return Response.json({ok:true});}
  if(/^\/api\/media\/\d+$/.test(url)&&['PATCH','DELETE'].includes(method)){
   if(options.mediaDeleteError&&method==='DELETE')return Response.json({error:'Falha local de remoção'},{status:503});
   const id=Number(url.split('/').at(-1));for(const owner of ['question','baseText'] as const){if(method==='DELETE')media[owner]=media[owner].filter(m=>m.id!==id);else{const m=media[owner].find(m=>m.id===id);if(m)m.altText=body.altText;}}return Response.json({ok:true});
  }
  throw new Error(`Unexpected offline request: ${method} ${url}`);
 }) as typeof fetch;
 const Component=options.componentPath?load<typeof import('../../components/questions/question-form')>(options.componentPath).QuestionForm:QuestionForm;
 root=createRoot(el('#test-root'));await act(async()=>{root!.render(options.shell?h(AppShell,null,h(Component,{editId:options.edit?question.id:undefined})):h(Component,{editId:options.edit?question.id:undefined}));await pause();});
 return {requests,notices,confirmations,destinations,mutations:()=>requests.filter(r=>r.method!=='GET'),saves:()=>requests.filter(r=>r.url.startsWith('/api/questions')&&r.method!=='GET'),async release(name:string){await act(async()=>{releases.get(name)?.();await pause();});}};
}
