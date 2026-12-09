import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {act,createElement as h} from "react";
import type {Root} from "react-dom/client";
import {installShellDom} from "./shell-dom.ts";
import {createUiLoader} from "./ui-module.ts";
import {demoStatistics} from "../fixtures/statistics.ts";
import type {StatisticsData} from "../../lib/types";
export const statisticsEnv=installShellDom(),statisticsDocument=statisticsEnv.document;
const extra=new Map<string,PropertyDescriptor|undefined>();for(const key of ["HTMLFormElement","HTMLOptionElement","Option","HTMLButtonElement","HTMLTextAreaElement"]){extra.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:Reflect.get(statisticsEnv.window,key)});}
// JSDOM has no layout: the Recharts container gets a fixed synthetic 640x300 box (never a measured viewport).
const rect=statisticsEnv.window.HTMLElement.prototype.getBoundingClientRect;
statisticsEnv.window.HTMLElement.prototype.getBoundingClientRect=function(){return this.classList.contains("recharts-responsive-container")?new statisticsEnv.window.DOMRect(0,0,640,300):rect.call(this);};
// Recharts 3 reads the container content box from clientWidth/clientHeight; report the same synthetic size.
for(const [prop,size] of [["clientWidth",640],["clientHeight",300]] as const){const own=Object.getOwnPropertyDescriptor(statisticsEnv.window.Element.prototype,prop)!;Object.defineProperty(statisticsEnv.window.HTMLElement.prototype,prop,{configurable:true,get(){return this.classList.contains("recharts-responsive-container")?size:own.get!.call(this);}});}
const cleanup=statisticsEnv.cleanup;statisticsEnv.cleanup=()=>{for(const[k,v]of extra){if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k);}cleanup();};
const load=createUiLoader({"./statistics.css":{},"next/navigation":{usePathname:()=>"/analytics",useSearchParams:()=>new URLSearchParams()},"next-themes":{useTheme:()=>({theme:"light",setTheme:(t:string)=>statisticsDocument.documentElement.classList.toggle("dark",t==="dark")})},"@/hooks/use-webmcp-tools":{useWebMcpTools:()=>{}}});
const {StatisticsDashboard}=load<typeof import("../../components/analytics/statistics-dashboard")>("components/analytics/statistics-dashboard.tsx"),{AppShell}=load<typeof import("../../components/shell/app-shell")>("components/shell/app-shell.tsx");
const require=createRequire(import.meta.url),{createRoot}=require("react-dom/client") as typeof import("react-dom/client");let root:Root|undefined;const originalFetch=globalThis.fetch;
const pause=()=>new Promise(resolve=>setTimeout(resolve,25));
export function el<T extends HTMLElement=HTMLElement>(selector:string):T{const n=statisticsDocument.querySelector<T>(selector);assert.ok(n,selector);return n;}
export async function click(n:HTMLElement){await act(async()=>{n.click();await pause();});}
export async function key(n:HTMLElement,key:string){await act(async()=>{n.dispatchEvent(new statisticsEnv.window.KeyboardEvent("keydown",{key,bubbles:true,cancelable:true}));await pause();});}
export async function select(selector:string,text:string){await key(el(selector),"ArrowDown");const node=[...statisticsDocument.querySelectorAll<HTMLElement>('[role="option"]')].find(n=>n.textContent===text);assert.ok(node,text);await key(node,"Enter");}
export async function dateInput(selector:string,value:string){await act(async()=>{const n=el<HTMLInputElement>(selector);Object.getOwnPropertyDescriptor(statisticsEnv.window.HTMLInputElement.prototype,"value")!.set!.call(n,value);n.dispatchEvent(new statisticsEnv.window.Event("input",{bubbles:true}));n.dispatchEvent(new statisticsEnv.window.Event("change",{bubbles:true}));await pause();});}
export async function tab(name:string){const n=[...statisticsDocument.querySelectorAll<HTMLElement>('[role="tab"]')].find(n=>n.textContent===name);assert.ok(n,name);await key(n,"Enter");}
export async function closeStatistics(){if(root)await act(async()=>{root!.unmount();root=undefined;await pause();});globalThis.fetch=originalFetch;}
export type StatisticsOptions={data?:StatisticsData;componentPath?:string;shell?:boolean;hold?:boolean;error?:string;networkError?:boolean};
export async function mountStatistics(options:StatisticsOptions={}){
 await closeStatistics();statisticsEnv.resize(1440);statisticsDocument.documentElement.classList.remove("dark");const requests:Array<{url:string;method:string;cache?:RequestCache;signal:AbortSignal}>=[],pending:Array<()=>void>=[];
 globalThis.fetch=((url:string,init:RequestInit={})=>{const signal=init.signal as AbortSignal;requests.push({url,method:init.method??"GET",cache:init.cache,signal});assert.ok(url.startsWith("/api/statistics?"));assert.equal(init.method??"GET","GET");return new Promise<Response>((resolve,reject)=>{const respond=()=>{if(signal.aborted){reject(new DOMException("Aborted","AbortError"));return;}if(options.networkError){reject(new Error("Falha local de transporte"));return;}const p=new URL(url,"https://fixture.invalid").searchParams;resolve(options.error?Response.json({error:options.error},{status:503}):Response.json({...options.data??demoStatistics(),period:p.get("period"),from:p.get("from"),to:p.get("to")}));};signal.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")),{once:true});if(options.hold)pending.push(respond);else respond();});}) as typeof fetch;
 const Component=options.componentPath?load<typeof import("../../components/analytics/statistics-dashboard")>(options.componentPath).StatisticsDashboard:StatisticsDashboard;
 root=createRoot(el("#test-root"));await act(async()=>{root!.render(options.shell?h(AppShell,null,h(Component)):h(Component));await pause();});return {requests,async release(){await act(async()=>{pending.splice(0).forEach(f=>f());await pause();});}};
}
