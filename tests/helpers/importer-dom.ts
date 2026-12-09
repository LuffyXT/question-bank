import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {act,createElement as h} from 'react';
import type {Root} from 'react-dom/client';
import type {ImportCandidate,ImportDetail,QuestionOption} from '../../lib/types';
import type {ExtractedFile} from '../../lib/client-file-extract';
import {installShellDom} from './shell-dom.ts';
import {createUiLoader} from './ui-module.ts';
import {importerDetail,importSource} from '../fixtures/importer.ts';
import {formCatalog} from '../fixtures/question-form.ts';
export const importEnv=installShellDom();
const extra=new Map<string,PropertyDescriptor|undefined>();
for(const key of ['HTMLFormElement','HTMLOptionElement','Option','HTMLButtonElement','HTMLTextAreaElement','sessionStorage','DOMParser']){extra.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(importEnv.window,key)});}
const cleanup=importEnv.cleanup;importEnv.cleanup=()=>{for(const[k,d]of extra){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}cleanup();};
const originalFetch=globalThis.fetch,originalConfirm=importEnv.window.confirm;const notices:string[]=[];
let extraction:(file:File)=>Promise<ExtractedFile>;
const load=createUiLoader({'./question-importer.css':{},'next/navigation':{usePathname:()=>'/import',useSearchParams:()=>new URLSearchParams()},'next-themes':{useTheme:()=>({theme:'light',setTheme:(t:string)=>importEnv.document.documentElement.classList.toggle('dark',t==='dark')})},'@/hooks/use-webmcp-tools':{useWebMcpTools:()=>{}},'@/lib/client-file-extract':{extractFile:(file:File)=>extraction(file)},sonner:{toast:{info:(s:string)=>notices.push(s),success:(s:string)=>notices.push(s),error:(s:string)=>notices.push(s),warning:(s:string)=>notices.push(s)}}});
const {QuestionImporter}=load<typeof import('../../components/import/question-importer')>('components/import/question-importer.tsx');
const {AppShell}=load<typeof import('../../components/shell/app-shell')>('components/shell/app-shell.tsx');
const {invalidateMeta}=load<typeof import('../../lib/client-meta')>('lib/client-meta.ts');
const require=createRequire(import.meta.url),{createRoot}=require('react-dom/client') as typeof import('react-dom/client');
const pause=()=>new Promise(resolve=>setTimeout(resolve,20));let root:Root|undefined;
export const importDocument=importEnv.document;
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const n=importDocument.querySelector<T>(selector);assert.ok(n,selector);return n;}
export async function click(n:HTMLElement){await act(async()=>{n.click();await pause();});}
export async function button(text:string,within:Pick<HTMLElement,'querySelectorAll'>=importDocument){const n=[...within.querySelectorAll<HTMLButtonElement>('button')].find(n=>n.textContent?.trim()===text);assert.ok(n,text);await click(n);}
export async function key(n:HTMLElement,key:string){await act(async()=>{n.dispatchEvent(new importEnv.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(selector:string,value:string){await key(el(selector),'ArrowDown');const n=[...importDocument.querySelectorAll<HTMLElement>('[role=option]')].find(n=>n.textContent===value);assert.ok(n,value);await key(n,'Enter');}
export async function input(selector:string,value:string){await act(async()=>{const n=el<HTMLInputElement|HTMLTextAreaElement>(selector),proto=n.tagName==='TEXTAREA'?importEnv.window.HTMLTextAreaElement.prototype:importEnv.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(n,value);n.dispatchEvent(new importEnv.window.Event('input',{bubbles:true}));await pause();});}
export async function submit(){await act(async()=>{el('form').dispatchEvent(new importEnv.window.Event('submit',{bubbles:true,cancelable:true}));await pause();});}
export async function files(names=['prova.txt'],selector='#import-files'){await act(async()=>{const n=el<HTMLInputElement>(selector);Object.defineProperty(n,'files',{configurable:true,value:names.map(name=>new File([importSource],name,{type:name.endsWith('.txt')?'text/plain':name.endsWith('.pdf')?'application/pdf':name.endsWith('.docx')?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/octet-stream'}))});n.dispatchEvent(new importEnv.window.Event('change',{bubbles:true}));await pause();});}
export async function openCandidate(id=101){const body=el(`#editor-${id}`);if(body.hidden)await button('Abrir questão',body.parentElement!);}
export async function closeImporter(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});invalidateMeta();globalThis.fetch=originalFetch;importEnv.window.confirm=originalConfirm;}
export type ImportOptions={componentPath?:string;shell?:boolean;detail?:ImportDetail;open?:boolean;historyEmpty?:boolean;metaError?:boolean;listError?:boolean;detailError?:boolean;holdLoad?:boolean;holdExtract?:boolean;extractError?:string;visuals?:ExtractedFile['visuals'];holdPrepare?:boolean;prepareError?:string;holdConfirm?:boolean;holdReview?:boolean;holdEntity?:boolean;reviewError?:string;candidateError?:string;entityError?:string;answerKeyError?:string;cancelError?:string;failedIds?:number[];reviewPendingIds?:number[];ambiguousConfirm?:boolean;ambiguousPersisted?:boolean;confirm429?:boolean;finalGetError?:boolean;mediaError?:boolean;extractedText?:string};
type Body=Record<string,unknown>&{items:ExtractedFile[];candidates:Array<{id:number;draft:ImportCandidate}>;candidateIds:number[];options:QuestionOption[]};
export async function mountImporter(options:ImportOptions={}){
 await closeImporter();importEnv.window.sessionStorage.clear();importEnv.resize(1440);importDocument.documentElement.classList.remove('dark');notices.length=0;
 const detail=structuredClone(options.detail??importerDetail());let confirmCalls=0,confirmationAttempted=false;const requests:Array<{url:string;method:string;body?:Body;data?:FormData}>=[],extracted:string[]=[],releases=new Map<string,()=>void>();
 const hold=(name:string)=>new Promise<void>(resolve=>releases.set(name,resolve));
 const recalc=()=>{detail.confirmedCount=detail.candidates.filter(c=>c.reviewState==='Importada').length;detail.reviewCount=detail.candidates.filter(c=>c.reviewState==='Revisada').length;detail.pendingCount=detail.candidates.filter(c=>c.reviewState==='Pendente').length;if(detail.confirmedCount===detail.candidates.length&&detail.candidates.length)detail.status='Importado';};
 extraction=async(file)=>{extracted.push(file.name);if(options.holdExtract)await hold('extract');if(options.extractError)throw new Error(options.extractError);return {name:file.name,type:file.type,size:file.size,hash:'local-fixture-sha256',text:options.extractedText??await file.text(),notes:null,hasVisual:Boolean(options.visuals?.length),visuals:options.visuals};};
 const review=(id:number,draft:ImportCandidate)=>{const index=detail.candidates.findIndex(c=>c.id===id);assert.ok(index>=0);detail.candidates[index]={...detail.candidates[index],...draft,year:draft.year==null||String(draft.year)===''?null:Number(draft.year),reviewState:options.reviewPendingIds?.includes(id)||!draft.disciplineId?'Pendente':'Revisada'};return detail.candidates[index].reviewState;};
 importEnv.window.confirm=()=>true;
 globalThis.fetch=(async(url:string,init?:RequestInit)=>{
  const method=init?.method??'GET',body=typeof init?.body==='string'?JSON.parse(init.body):undefined,data=init?.body instanceof FormData?init.body:undefined;requests.push({url,method,body,data});
  if(url.startsWith('data:image/'))return new Response(new Blob(['offline image'],{type:'image/png'}));
  if(url==='/api/meta'){if(options.holdLoad)await hold('load');return options.metaError?Response.json({error:'Catálogo de importação indisponível'},{status:503}):Response.json(formCatalog);}
  if(url==='/api/imports'&&method==='GET')return options.listError?Response.json({error:'Histórico local indisponível'},{status:503}):Response.json({imports:options.historyEmpty?[]:[detail]});
  if(url==='/api/imports'&&method==='POST'){if(options.holdPrepare)await hold('prepare');if(options.prepareError)return Response.json({error:options.prepareError},{status:400});return Response.json({imports:[detail]});}
  if(url==='/api/imports/71'&&method==='GET'){if(options.detailError||options.finalGetError&&confirmationAttempted)return Response.json({error:'Não foi possível abrir a revisão local'},{status:503});return Response.json({import:detail});}
  if(url==='/api/imports/71/reviews'&&method==='PATCH'){
   if(options.holdReview)await hold('review');if(options.reviewError)return Response.json({error:options.reviewError},{status:422});
   const results=body.candidates.map(({id,draft}:{id:number;draft:ImportCandidate})=>options.failedIds?.includes(id)?{id,ok:false,reason:'Validação local do candidato'}:{id,ok:true,state:review(id,draft)});recalc();return Response.json({results});
  }
  if(url==='/api/imports/71'&&method==='PATCH'){
   if(body.action==='confirm'){
    confirmCalls++;confirmationAttempted=true;if(options.holdConfirm)await hold('confirm');if(options.confirm429&&confirmCalls===1)return Response.json({error:'Rejeição local antes da execução'},{status:429});
    const results=body.candidateIds.map((id:number)=>{const c=detail.candidates.find(c=>c.id===id)!;if(options.failedIds?.includes(id))return {id,reason:'Classificação pendente — causa local preservada'};if(!options.ambiguousConfirm||options.ambiguousPersisted){c.reviewState=c.duplicateDecision==='descartar'?'Descartada':'Importada';c.confirmedQuestionId=5000+id;}return {id,state:c.reviewState,questionId:c.confirmedQuestionId};});recalc();if(options.ambiguousConfirm)throw new Error('Offline transport fixture');return Response.json({import:detail,results});
   }
   if(body.action==='apply-answer-key'){if(options.answerKeyError)return Response.json({error:options.answerKeyError},{status:422});detail.candidates[0].answerKey='ANULADA';return Response.json({import:detail});}
   if(body.action==='cancel'){if(options.cancelError)return Response.json({error:options.cancelError},{status:503});if(!detail.confirmedCount)return Response.json({import:null,removed:true});detail.candidates=detail.candidates.filter(c=>c.reviewState==='Importada');recalc();return Response.json({import:detail,removed:false});}
  }
  if(/^\/api\/import-candidates\/\d+\/entities$/.test(url)&&method==='POST'){
   if(options.holdEntity)await hold('entity');if(options.entityError)return Response.json({error:options.entityError},{status:409});const id=Number(url.split('/')[3]),candidate=detail.candidates.find(c=>c.id===id)!;candidate.missingEntities=[];candidate.reviewState='Pendente';return Response.json({linked:1,entityId:999});
  }
  if(/^\/api\/import-candidates\/\d+$/.test(url)&&method==='PATCH'){
   if(options.holdReview)await hold('review');if(options.candidateError)return Response.json({error:options.candidateError},{status:422});const id=Number(url.split('/').at(-1));if(body.action==='remove'){detail.candidates.find(c=>c.id===id)!.reviewState='Removida';return Response.json({ok:true,state:'Removida'});}const state=review(id,body);recalc();return Response.json({ok:true,state});
  }
  if(url==='/api/media'&&method==='POST'){
   if(options.mediaError)return Response.json({error:'Falha local de upload'},{status:503});const owner=String(data!.get('owner')),id=Number(data!.get('id'));const target=owner==='candidate'?detail.candidates.find(c=>c.id===id):detail.baseTexts.find(b=>b.id===id);assert.ok(target);target.images=[...(target.images??[]),{id:9999,altText:String(data!.get('altText')),originalName:(data!.get('file') as File).name,mimeType:'image/png',sizeBytes:12,sortOrder:0}];return Response.json({media:{id:9999}});
  }
  if(url.startsWith('/api/media?')){const u=new URL(url,'https://offline.test'),owner=u.searchParams.get('owner'),id=Number(u.searchParams.get('id'));return Response.json({images:(owner==='candidate'?detail.candidates.find(c=>c.id===id):detail.baseTexts.find(b=>b.id===id))?.images??[]});}
  throw new Error(`Unexpected offline request: ${method} ${url}`);
 }) as typeof fetch;
 const Component=options.componentPath?load<typeof import('../../components/import/question-importer')>(options.componentPath).QuestionImporter:QuestionImporter;
 root=createRoot(el('#test-root'));await act(async()=>{root!.render(options.shell?h(AppShell,null,h(Component)):h(Component));await pause();});
 const openHistory=async()=>{const n=[...importDocument.querySelectorAll<HTMLButtonElement>('button')].find(n=>n.textContent?.includes(detail.originalName));assert.ok(n);await click(n);};
 if(options.open)await openHistory(); 
 return {requests,extracted,notices,detail:()=>detail,mutations:()=>requests.filter(r=>r.method!=='GET'),confirms:()=>requests.filter(r=>r.body?.action==='confirm'),async open(){await openHistory();},async release(name:string){await act(async()=>{releases.get(name)?.();await pause();});}};
}
