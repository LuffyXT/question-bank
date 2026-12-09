import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {act,createElement as h} from "react";
import type {Root} from "react-dom/client";
import type {Discipline} from "../../lib/types";
import {installShellDom} from "./shell-dom.ts";
import {createUiLoader} from "./ui-module.ts";
import {historyRows,historyDisciplines} from "../fixtures/history.ts";
import type {HistoryRow} from "../fixtures/history.ts";

export const historyEnv=installShellDom(),historyDocument=historyEnv.document;
const extra=new Map<string,PropertyDescriptor|undefined>();
for(const key of ["HTMLFormElement","HTMLOptionElement","Option","HTMLButtonElement","HTMLTextAreaElement"]){extra.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(historyEnv.window,key)});}
const cleanup=historyEnv.cleanup;historyEnv.cleanup=()=>{for(const[key,descriptor]of extra){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}cleanup();};
const originalFetch=globalThis.fetch;
const notices:Array<{kind:string;text:string}>=[];
const load=createUiLoader({
 "./history.css":{},
 "next/navigation":{usePathname:()=>"/history",useSearchParams:()=>new URLSearchParams()},
 "next-themes":{useTheme:()=>({theme:"light",setTheme:(t:string)=>historyDocument.documentElement.classList.toggle("dark",t==="dark")})},
 "@/hooks/use-webmcp-tools":{useWebMcpTools:()=>{}},
 sonner:{toast:Object.fromEntries(["success","error","info"].map(kind=>[kind,(text:string)=>notices.push({kind,text})]))},
});
const {HistoryTable}=load<typeof import("../../components/history/history-table")>("components/history/history-table.tsx");
const {AppShell}=load<typeof import("../../components/shell/app-shell")>("components/shell/app-shell.tsx");
const {invalidateMeta}=load<typeof import("../../lib/client-meta")>("lib/client-meta.ts");
const require=createRequire(import.meta.url),{createRoot}=require("react-dom/client") as typeof import("react-dom/client");
let root:Root|undefined;
const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const node=historyDocument.querySelector<T>(selector);assert.ok(node,selector);return node;}
export async function click(node:HTMLElement){await act(async()=>{node.click();await pause();});}
export async function button(text:string,within:Pick<HTMLElement,"querySelectorAll">=historyDocument){const node=[...within.querySelectorAll<HTMLButtonElement>("button")].find(n=>n.textContent?.trim()===text);assert.ok(node,text);await click(node);}
export async function key(node:HTMLElement,key:string){await act(async()=>{node.dispatchEvent(new historyEnv.window.KeyboardEvent("keydown",{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(selector:string,text:string){await key(el(selector),"ArrowDown");const node=[...historyDocument.querySelectorAll<HTMLElement>("[role=option]")].find(n=>n.textContent===text);assert.ok(node,text);await key(node,"Enter");}
export async function closeHistory(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});invalidateMeta();globalThis.fetch=originalFetch;}
export type HistoryOptions={componentPath?:string;shell?:boolean;rows?:HistoryRow[];disciplines?:Discipline[];holdLoad?:boolean;loadError?:string;holdDelete?:boolean;deleteError?:string;preflightError?:boolean;preflightTotal?:number;emptyAtPage?:number};
type Body={mode:"selected"|"filtered"|"all";ids?:number[];disciplineId:number|null;result:string|null;expectedCount:number};
export async function mountHistory(options:HistoryOptions={}){
 await closeHistory();historyEnv.resize(1440);historyDocument.documentElement.classList.remove("dark");notices.length=0;
 let rows=structuredClone(options.rows??historyRows),loads=0;const disciplines=structuredClone(options.disciplines??historyDisciplines),requests:Array<{url:string;method:string;body?:Body}>=[],releases=new Map<string,()=>void>();
 const hold=(name:string)=>new Promise<void>(resolve=>releases.set(name,resolve));
 const filtered=(discipline:string|null,result:string|null)=>rows.filter(r=>(!discipline||r.disciplineName===disciplines.find(d=>d.id===Number(discipline))?.name)&&(!result||r.result===result));
 globalThis.fetch=(async(url:string,init?:RequestInit)=>{
  const method=init?.method??"GET",body=typeof init?.body==="string"?JSON.parse(init.body) as Body:undefined;requests.push({url,method,body});
  if(url==="/api/meta"&&method==="GET")return Response.json({disciplines});
  if(url.startsWith("/api/attempts?")&&method==="GET"){
   const p=new URL(url,"https://fixture.invalid").searchParams,preflight=p.get("limit")==="1";
   if(preflight&&options.preflightError)return Response.json({error:"Pré-conferência indisponível"},{status:503});
   if(!preflight){loads++;if(options.holdLoad)await hold("load");if(options.loadError)return Response.json({error:options.loadError},{status:503});}
   const entries=filtered(p.get("disciplineId"),p.get("result")),offset=Number(p.get("offset")??0),limit=Math.min(250,Math.max(1,Number(p.get("limit")??100)));
   if(options.emptyAtPage!=null&&offset>=options.emptyAtPage*100)return Response.json({attempts:[],total:Math.min(entries.length,100)});
   return Response.json({attempts:entries.slice(offset,offset+limit),total:preflight&&options.preflightTotal!=null?options.preflightTotal:entries.length});
  }
  if(url==="/api/attempts"&&method==="DELETE"&&body){
   if(options.holdDelete)await hold("delete");if(options.deleteError)return Response.json({error:options.deleteError},{status:409});
   const target=body.mode==="all"?rows:body.mode==="filtered"?filtered(body.disciplineId==null?null:String(body.disciplineId),body.result):rows.filter(r=>body.ids?.includes(r.id));
   const ids=new Set(target.map(r=>r.id));rows=rows.filter(r=>!ids.has(r.id));return Response.json({ok:true,affected:ids.size,message:`${ids.size} tentativa(s) removida(s).`});
  }
  throw new Error(`Unexpected offline request: ${method} ${url}`);
 }) as typeof fetch;
 const Component=options.componentPath?load<typeof import("../../components/history/history-table")>(options.componentPath).HistoryTable:HistoryTable;
 root=createRoot(el("#test-root"));await act(async()=>{root!.render(options.shell?h(AppShell,null,h(Component)):h(Component));await pause();});
 return {requests,notices,rows:()=>rows,loads:()=>loads,mutations:()=>requests.filter(r=>r.method!=="GET"),async release(name:string){await act(async()=>{releases.get(name)?.();await pause();});}};
}
