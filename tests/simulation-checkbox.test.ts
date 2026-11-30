import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import test,{after,afterEach} from 'node:test';
import {act,createElement as h} from 'react';
import {compiledDesignCss,postcss} from './helpers/design-theme.ts';
import {createUiLoader} from './helpers/ui-module.ts';
import {simEnv,simDocument as d,el,mountSimulation,closeSimulation,click,check} from './helpers/simulation-dom.ts';

afterEach(closeSimulation);after(()=>simEnv.cleanup());
const base='7830768b5b7b5adb45fedc1fe46136e427befbdc';
const css=readFileSync('components/simulations.css','utf8');
type CssNode={type:string;selector?:string;nodes?:CssNode[];toString():string};
function rules(root:CssNode):CssNode[]{return (root.type==='rule'?[root]:[]).concat((root.nodes??[]).flatMap(rules));}
const local=await postcss([]).process(css,{from:'components/simulations.css'});
// Verify selectors against actual mounted Radix elements. This catches broad
// button rules without pretending that JSDOM computes layout or paint.
const geometry=(node:Element)=>rules(local.root).filter(r=>r.selector&&node.matches(r.selector)).flatMap(r=>(r.nodes??[]).filter(n=>n.type==='decl'&&/^(?:(?:min|max)-)?(?:height|width|block-size|inline-size):/.test(n.toString())).map(n=>n.toString()));
const labelFor=(text:string)=>[...d.querySelectorAll<HTMLLabelElement>('label')].find(label=>label.textContent?.trim()===text)!;

test('Etapa 5A: checkboxes Radix de todos os filtros não recebem geometria de botões de ação',async()=>{
 const driver=await mountSimulation({view:'builder'});await check('Escolher disciplinas');
 for(const text of ['Língua Portuguesa','Direito Constitucional','Nunca respondidas','Já erradas','Marcadas para revisão','Com comentário','Somente classificadas','Excluir anuladas','Banca de referência','Banca municipal','Prefeitura Municipal','Ministério Público','Concurso de referência','Seleção regional','2026','2023']){
  const label=labelFor(text);assert.ok(label,text);const checkbox=label.querySelector<HTMLButtonElement>('[data-slot=checkbox]');assert.ok(checkbox,text);
  assert.equal(checkbox.tagName,'BUTTON');assert.equal(checkbox.getAttribute('role'),'checkbox');assert.equal(checkbox.classList.contains('size-4'),true);
  assert.deepEqual(geometry(checkbox),[],`${text}: seleção não deve receber height:auto ou min-height de ação`);
  assert.equal(label.matches('[data-simulation-builder] label:has(> [data-slot=checkbox])'),true);
 }
 assert.equal(d.querySelectorAll('[data-simulation-builder] [data-slot=checkbox]').length,16);
 assert.ok(geometry(el('.sim-create-button')).includes('min-height: 2.75rem'));
 assert.ok(geometry(el('[role=combobox][aria-label="Cronômetro"]')).includes('min-height: 2.75rem'));
 assert.equal(driver.requests.some(r=>r.init?.method==='POST'),false);
});

test('Etapa 5A: rótulos clicáveis alternam checked em disciplinas, booleanos e quatro catálogos',async()=>{
 const driver=await mountSimulation({view:'builder'});await check('Escolher disciplinas');
 for(const text of ['Língua Portuguesa','Nunca respondidas','Banca de referência','Prefeitura Municipal','Concurso de referência','2026']){
  const label=labelFor(text),checkbox=label.querySelector<HTMLButtonElement>('[role=checkbox]')!;
  for(const state of [true,false]){await click(label);assert.equal(checkbox.getAttribute('aria-checked'),String(state),text);assert.equal(checkbox.getAttribute('data-state'),state?'checked':'unchecked');assert.deepEqual(geometry(checkbox),[]);}
 }
 assert.equal(el('[data-slot=checkbox][data-state=checked]').closest('label')?.textContent?.trim(),'Excluir anuladas');
 assert.equal(driver.requests.filter(r=>r.init?.method).length,0);
});

test('Etapa 5A: estados de foco e disabled preservam o componente Radix original',async()=>{
 await mountSimulation({view:'builder'});const enabled=el<HTMLButtonElement>('[data-slot=checkbox]');
 await act(async()=>{enabled.focus();});assert.ok(d.activeElement===enabled);assert.equal(enabled.tabIndex,0);assert.ok(enabled.classList.contains('control-focus'));
 const load=createUiLoader(),{Checkbox}=load<typeof import('../components/ui/checkbox')>('components/ui/checkbox.tsx');
 const require=createRequire(import.meta.url),{createRoot}=require('react-dom/client') as typeof import('react-dom/client');
 const host=d.createElement('div');d.body.appendChild(host);const root=createRoot(host);let changes=0;
 try{
  for(const checked of [false,true]){
   await act(async()=>{root.render(h('div',{'data-simulation-builder':''},h('label',null,h(Checkbox,{disabled:true,checked,onCheckedChange:()=>changes++}),'Fixture disabled')));});
   const disabled=host.querySelector<HTMLButtonElement>('[role=checkbox]')!;assert.equal(disabled.disabled,true);assert.equal(disabled.getAttribute('aria-checked'),String(checked));assert.ok(disabled.classList.contains('control-disabled'));assert.deepEqual(geometry(disabled),[]);await click(disabled);assert.equal(changes,0);
  }
 }finally{await act(async()=>{root.unmount();});host.remove();}
});

test('Etapa 5A: CSS compilado mantém indicador quadrado de 1rem/1,5rem e rótulo de 2,75rem',async()=>{
 const compiled=await compiledDesignCss();
 const square=rules(compiled.root).find(r=>r.selector==='.size-4');assert.ok(square);assert.match(square.toString(),/width: calc\(var\(--spacing\) \* 4\)/);assert.match(square.toString(),/height: calc\(var\(--spacing\) \* 4\)/);
 const global=readFileSync('app/globals.css','utf8');assert.match(global,/--control-touch-height: 2\.75rem/);assert.match(global,/@media \(max-width: 767px\)[\s\S]*?\[data-slot="checkbox"\] \{ width: 1\.5rem; height: 1\.5rem; \}/);
 assert.match(css,/label:has\(> \[data-slot=checkbox\]\) \{ min-height: var\(--control-touch-height\); \}/);
 const focus=rules(compiled.root).find(r=>r.selector==='.control-focus');assert.ok(focus);assert.match(focus.toString(),/&:focus-visible/);assert.match(focus.toString(),/outline/);
 // Dimensions above are declared geometry, not computed browser measurements.
});

for(const dark of [false,true])for(const width of [1440,390,320])test(`Etapa 5A: seleção intacta com tema ${dark?'escuro':'claro'} e viewport simulado ${width}`,async()=>{
 const driver=await mountSimulation({view:'builder'});await act(async()=>{d.documentElement.classList.toggle('dark',dark);simEnv.resize(width);});
 await click(labelFor('Com comentário'));assert.equal(labelFor('Com comentário').querySelector('[role=checkbox]')?.getAttribute('aria-checked'),'true');
 for(const checkbox of d.querySelectorAll('[data-slot=checkbox]'))assert.deepEqual(geometry(checkbox),[]);
 assert.equal(driver.requests.filter(r=>r.init?.method).length,0);
});

test('Etapa 5A: diff de produto limitado ao seletor de ação e à área clicável dos rótulos',()=>{
 const old=execFileSync('git',['show',`${base}:components/simulations.css`],{encoding:'utf8'});
 const expected=old.replace('[data-simulation-builder] button {','[data-simulation-builder] button[data-slot=button] {').replace('[data-simulation-builder] [role=combobox] {','[data-simulation-builder] label:has(> [data-slot=checkbox]) { min-height: var(--control-touch-height); }\n[data-simulation-builder] [role=combobox] {');
 assert.equal(css,expected);
 for(const file of ['components/simulation-builder.tsx','components/simulation-runner.tsx','components/simulation-history.tsx','components/catalog-multi-filter.tsx','components/ui/checkbox.tsx','app/globals.css','lib/reading-preferences.ts','lib/server/simulations.ts'])assert.equal(readFileSync(file,'utf8'),execFileSync('git',['show',`${base}:${file}`],{encoding:'utf8'}),file);
});
