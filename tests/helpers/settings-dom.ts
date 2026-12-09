import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {act,createElement as h} from "react";
import type {Root} from "react-dom/client";
import {JSDOM} from "jsdom";
import {createUiLoader} from "./ui-module.ts";
import {settingsPayload,settingsBaseTexts,settingsEntity} from "../fixtures/settings.ts";
import type {SettingsPayload,SettingsEntity} from "../fixtures/settings.ts";
import type {DeletionImpact} from "../../lib/server/deletion";
export const settingsEnv=installSettingsDom(),settingsDocument=settingsEnv.document;
const previous=new Map<string,PropertyDescriptor|undefined>();for(const key of ['localStorage','HTMLFormElement','HTMLOptionElement','Option','HTMLButtonElement','HTMLTextAreaElement']){previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(settingsEnv.window,key)});}

const cleanup=settingsEnv.cleanup;settingsEnv.cleanup=()=>{for(const[k,v]of previous){if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k);}cleanup();};
const notices:Array<{kind:string;text:string}>=[];
const load=createUiLoader({'./settings.css':{},'next/navigation':{usePathname:()=>'/settings',useSearchParams:()=>new URLSearchParams()},'@/hooks/use-webmcp-tools':{useWebMcpTools:()=>{}},sonner:{toast:Object.fromEntries(['success','error','info','warning'].map(kind=>[kind,(text:string)=>notices.push({kind,text})]))}});
const {SettingsPanel}=load<typeof import('../../components/settings/settings-panel')>('components/settings/settings-panel.tsx'),{AppShell}=load<typeof import('../../components/shell/app-shell')>('components/shell/app-shell.tsx'),{ThemeProvider}=load<typeof import('../../components/providers/theme-provider')>('components/providers/theme-provider.tsx'),{I18nProvider}=load<typeof import('../../components/providers/i18n-provider')>('components/providers/i18n-provider.tsx');
const require=createRequire(import.meta.url),{createRoot}=require('react-dom/client') as typeof import('react-dom/client');let root:Root|undefined;const originalFetch=globalThis.fetch;
const proto=settingsEnv.window.Storage.prototype,get=proto.getItem,set=proto.setItem,remove=proto.removeItem;let restore=()=>{};
const pause=()=>new Promise(resolve=>setTimeout(resolve,25));
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const n=settingsDocument.querySelector<T>(selector);assert.ok(n,selector);return n;}
export async function click(n:HTMLElement){await act(async()=>{n.click();await pause();});}
export async function button(text:string,within:Pick<HTMLElement,'querySelectorAll'>=settingsDocument){const n=[...within.querySelectorAll<HTMLButtonElement>('button')].find(n=>n.textContent?.trim()===text);assert.ok(n,text);await click(n);}
export async function key(n:HTMLElement,key:string){await act(async()=>{n.dispatchEvent(new settingsEnv.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(selector:string,text:string){await key(el(selector),'ArrowDown');const n=[...settingsDocument.querySelectorAll<HTMLElement>('[role=option]')].find(n=>n.textContent===text);assert.ok(n,text);await key(n,'Enter');}
export async function input(selector:string,value:string){await act(async()=>{const n=el<HTMLInputElement|HTMLTextAreaElement>(selector),p=n.tagName==='TEXTAREA'?settingsEnv.window.HTMLTextAreaElement.prototype:settingsEnv.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value')!.set!.call(n,value);n.dispatchEvent(new settingsEnv.window.Event('input',{bubbles:true}));n.dispatchEvent(new settingsEnv.window.Event('change',{bubbles:true}));await pause();});}
export async function submit(){await act(async()=>{el('form').dispatchEvent(new settingsEnv.window.Event('submit',{bubbles:true,cancelable:true}));await pause();});}
export async function closeSettings(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});restore();restore=()=>{};globalThis.fetch=originalFetch;proto.getItem=get;proto.setItem=set;proto.removeItem=remove;}
export type SettingsOptions={locale?:'en'|'pt-BR';componentPath?:string;shell?:boolean;data?:SettingsPayload;bases?:typeof settingsBaseTexts;theme?:string|null;keepStorage?:boolean;storageReadError?:boolean;storageWriteError?:boolean;loadError?:string;reloadError?:string;mutationError?:string;impactError?:string;baseError?:string;baseSaveError?:string;baseDeleteError?:string;mediaError?:string;media?:Array<{id:number;baseTextId:number;originalName:string;mimeType:string;sizeBytes:number;sortOrder:number;altText:string}>;hold?:'load'|'mutation'|'impact'|'base-save'|'base-detail'|'base-index'|'base-delete'|'media';impact?:DeletionImpact;confirm?:boolean;prompt?:string|null;bulkBlocked?:number[]};
export async function mountSettings(options:SettingsOptions={}){
 await closeSettings();settingsEnv.resize(1440);if(!options.keepStorage){settingsEnv.window.localStorage.clear();if(options.theme!=null)set.call(settingsEnv.window.localStorage,'theme',options.theme);}settingsDocument.documentElement.classList.remove('dark','light','system','sepia');notices.length=0;
 const data=structuredClone(options.data??settingsPayload());let bases=structuredClone(options.bases??settingsBaseTexts),loads=0,nextMediaId=500;const media:Array<{id:number;baseTextId:number;originalName:string;mimeType:string;sizeBytes:number;sortOrder:number;altText:string}>=structuredClone(options.media??[]);const baseImages=(id:number)=>media.filter(m=>m.baseTextId===id).sort((a,b)=>a.sortOrder-b.sortOrder).map(({id,originalName,mimeType,sizeBytes,sortOrder,altText})=>({id,originalName,mimeType,sizeBytes,sortOrder,altText}));const requests:Array<{url:string;method:string;body?:Record<string,unknown>}>=[],writes:Array<{key:string;value?:string;operation:string}>=[],prompts:string[]=[],confirms:string[]=[],events:string[]=[],pending=new Map<string,Array<()=>void>>();
 proto.getItem=function(k:string){if(options.storageReadError)throw new Error('Storage local indisponível');return get.call(this,k);};proto.setItem=function(k:string,v:string){writes.push({key:k,value:v,operation:'set'});if(options.storageWriteError)throw new Error('Storage bloqueado');return set.call(this,k,v);};proto.removeItem=function(k:string){writes.push({key:k,operation:'remove'});return remove.call(this,k);};
 settingsEnv.window.prompt=(text)=>{prompts.push(String(text));return options.prompt??null;};settingsEnv.window.confirm=(text)=>{confirms.push(String(text));return options.confirm??true;};
 const meta=()=>events.push('bank-meta-changed'),base=()=>events.push('bank-base-texts-changed');settingsEnv.window.addEventListener('bank-meta-changed',meta);settingsEnv.window.addEventListener('bank-base-texts-changed',base);restore=()=>{settingsEnv.window.removeEventListener('bank-meta-changed',meta);settingsEnv.window.removeEventListener('bank-base-texts-changed',base);};
 const hold=async(name:string)=>{if(options.hold===name)await new Promise<void>(resolve=>pending.set(name,[...pending.get(name)??[],resolve]));};
 globalThis.fetch=(async(url:string,init:RequestInit={})=>{const method=init.method??'GET',body=typeof init.body==='string'?JSON.parse(init.body):undefined;requests.push({url,method,body});const p=new URL(url,'https://fixture.invalid').searchParams;
 if(url==='/api/settings/entities'&&method==='GET'){loads++;await hold('load');if(options.loadError||loads>1&&options.reloadError)return Response.json({error:options.loadError??options.reloadError},{status:503});return Response.json(data);}
 if(url.startsWith('/api/settings/entities?impact=1')&&method==='GET'){await hold('impact');if(options.impactError)return Response.json({error:options.impactError},{status:503});const entity=data.entities.find(e=>e.kind===p.get('kind')&&e.id===Number(p.get('id')));return Response.json({impact:options.impact??{name:entity?.name??'Cadastro',dependencies:[],requiresPermanent:false}});}
 if(url.startsWith('/api/base-texts')&&method==='GET'){if(options.baseError)return Response.json({error:options.baseError},{status:503});if(p.has('id')){await hold('base-detail');const found=bases.find(b=>b.id===Number(p.get('id')));return Response.json({baseText:found&&{...found,images:baseImages(found.id)}});}if(p.get('summary')!=='1'){await hold('base-index');return Response.json({baseTexts:bases.slice(0,500)});}const page=Number(p.get('page'));return Response.json({baseTexts:bases.slice((page-1)*50,page*50).map(({id,title,questionCount})=>({id,title,questionCount,imageCount:baseImages(id).length})),total:bases.length,page});}
 if(url.startsWith('/api/media?')&&method==='GET'){return Response.json({images:baseImages(Number(p.get('id')))});}
 if(url==='/api/media'&&method==='POST'){await hold('media');const form=init.body as FormData;if(options.mediaError)return Response.json({error:options.mediaError},{status:409});const file=form.get('file') as File,id=nextMediaId++;media.push({id,baseTextId:Number(form.get('id')),originalName:file.name,mimeType:file.type,sizeBytes:file.size,sortOrder:media.length,altText:String(form.get('altText')??'')});requests.at(-1)!.body={owner:form.get('owner'),id:form.get('id'),fileName:file.name};return Response.json({imageId:id},{status:201});}
 if(/^\/api\/media\/\d+$/.test(url)&&method==='DELETE'){const id=Number(url.split('/').at(-1)),index=media.findIndex(m=>m.id===id);if(index<0)return Response.json({error:'Imagem não encontrada.'},{status:404});media.splice(index,1);return Response.json({ok:true});}
 if(url==='/api/base-texts'&&method==='PATCH'){await hold('base-save');if(options.baseSaveError)return Response.json({error:options.baseSaveError},{status:503});bases=bases.map(b=>b.id===body.id?{...b,...body}:b);return Response.json({ok:true,...body});}
 if(url.startsWith('/api/base-texts?id=')&&method==='DELETE'){await hold('base-delete');if(options.baseDeleteError)return Response.json({error:options.baseDeleteError},{status:503});const id=Number(p.get('id')),target=bases.find(b=>b.id===id);if(!target)return Response.json({error:'Texto-base não encontrado.'},{status:404});bases=bases.filter(b=>b.id!==id);return Response.json({ok:true,id,unlinkedQuestions:target.questionCount,unlinkedImportBaseTexts:0,removedImages:0,message:target.questionCount?`Texto-base excluído; ${target.questionCount} questão(ões) ficaram sem texto-base.`:'Texto-base excluído.'});}
 if(url.startsWith('/api/settings/entities')&&method!=='GET'){await hold('mutation');if(options.mutationError)return Response.json({error:options.mutationError},{status:409});if(url.endsWith('/bulk')){const ids=body.ids as number[],blocked=options.bulkBlocked??[],removed=ids.filter(id=>!blocked.includes(id));data.entities=data.entities.filter(e=>e.kind!==body.kind||!removed.includes(e.id));return Response.json({ok:true,affected:removed.length,results:ids.map(id=>({id,ok:!blocked.includes(id),...blocked.includes(id)?{reason:'Em uso por questões, candidatas ou entidades filhas.'}:{}}))});}if(method==='POST')data.entities.push(settingsEntity(900,body.kind,body.name,{parentId:body.parentId??null}));if(method==='PATCH')data.entities=data.entities.flatMap((e:SettingsEntity)=>e.kind!==body.kind||e.id!==body.id?[e]:body.action==='merge'?[]:[{...e,...body.action==='toggle'?{active:body.active?1:0}:{name:body.name,active:body.active===undefined?e.active:body.active?1:0,sortOrder:body.sortOrder??e.sortOrder,parentId:body.parentId??e.parentId}}]);if(method==='DELETE')data.entities=data.entities.filter(e=>e.kind!==p.get('kind')||e.id!==Number(p.get('id')));return Response.json({ok:true,message:'Configuração confirmada no ambiente local.'});}
 if(url==='/api/maintenance'&&method==='POST'){await hold('mutation');if(options.mutationError)return Response.json({error:options.mutationError},{status:409});if(body.action==='clear-logs')data.technicalLogCount=0;else data.temporaryImports=data.temporaryImports.filter(i=>i.id!==body.importId);return Response.json({ok:true,message:'Manutenção confirmada no ambiente local.'});}
 throw new Error(`Unexpected offline request: ${method} ${url}`);
 }) as typeof fetch;
 const Component=options.componentPath?load<typeof import('../../components/settings/settings-panel')>(options.componentPath).SettingsPanel:SettingsPanel;root=createRoot(el('#test-root'));await act(async()=>{const tree=h(ThemeProvider,null,options.shell?h(AppShell,null,h(Component)):h(Component));root!.render(options.locale?h(I18nProvider,{initialLocale:options.locale,children:tree}):tree);await pause();});
 return {requests,writes,prompts,confirms,notices,events,data:()=>data,bases:()=>bases,media:()=>media,mutations:()=>requests.filter(r=>r.method!=='GET'),async release(name:string){await act(async()=>{pending.get(name)?.splice(0).forEach(f=>f());await pause();});}};
}

// Scoped copy of the foundation DOM harness: next-themes also needs legacy media listeners.
// This is a simulated DOM. It has no layout/paint or browser Tab default action.
function installSettingsDom(width = 1440) {
  const dom = new JSDOM("<!doctype html><html><body><div id='test-root'></div></body></html>", {
    url: "https://navigation.test/practice", pretendToBeVisual: true,
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const expose = (key: string, value: unknown) => {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  const win = dom.window;
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "NodeFilter", "MutationObserver", "CustomEvent", "Event", "KeyboardEvent", "MouseEvent", "FocusEvent", "DocumentFragment", "HTMLSelectElement"])
    expose(key, key === "window" ? win : key === "document" ? win.document : key === "navigator" ? win.navigator : Reflect.get(win, key));
  expose("getComputedStyle", win.getComputedStyle.bind(win));
  expose("requestAnimationFrame", win.requestAnimationFrame.bind(win));
  expose("cancelAnimationFrame", win.cancelAnimationFrame.bind(win));
  expose("IS_REACT_ACT_ENVIRONMENT", true);
  expose("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const media = new Set<{ callback: EventListenerOrEventListenerObject; query: string }>();
  const matches = (query: string) => query.includes("max-width: 767px") ? win.innerWidth < 768 : false;
  Object.defineProperty(win, "matchMedia", { value: (query: string) => ({
    media: query, get matches() { return matches(query); },
    addListener: (callback: EventListenerOrEventListenerObject) => media.add({ callback, query }),
    removeListener: (callback: EventListenerOrEventListenerObject) => { for (const item of media) if (item.callback === callback && item.query === query) media.delete(item); },
    addEventListener: (_: string, callback: EventListenerOrEventListenerObject) => media.add({ callback, query }),
    removeEventListener: (_: string, callback: EventListenerOrEventListenerObject) => {
      for (const item of media) if (item.callback === callback && item.query === query) media.delete(item);
    },
  }) });
  Object.defineProperty(win, "innerWidth", { configurable: true, writable: true, value: width });
  win.HTMLElement.prototype.scrollIntoView = () => {};
  return {
    window: win, document: win.document,
    resize(nextWidth: number) {
      const old = win.innerWidth;
      Object.defineProperty(win, "innerWidth", { configurable: true, writable: true, value: nextWidth });
      if ((old < 768) !== (nextWidth < 768)) {
        for (const { callback, query } of media) {
          const event = Object.assign(new win.Event("change"), { matches: matches(query), media: query });
          if (typeof callback === "function") callback(event);
          else callback.handleEvent(event);
        }
      }
      win.dispatchEvent(new win.Event("resize"));
    },
    cleanup() {
      dom.window.close();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}
