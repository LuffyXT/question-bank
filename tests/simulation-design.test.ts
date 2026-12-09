import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {themeTokens,contrast,postcss} from './helpers/design-theme.ts';
test('Simulados: estilos locais compilam, só usam tokens existentes e não bloqueiam leitura/rolagem',async()=>{
 const css=readFileSync('components/mock-exams/simulations.css','utf8'),global=readFileSync('app/globals.css','utf8')+readFileSync('components/mock-exams/simulation-history.tsx','utf8');
 await postcss([]).process(css,{from:'components/mock-exams/simulations.css'});
 for(const [,token] of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${token}:`),token);
 assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|68ch|position:\s*(fixed|sticky)|transition-all|animation:\s*(?!none)[a-z]/);
 assert.match(css,/\[data-simulation-runner\] \{ max-width: 100%/);assert.match(css,/max-height: 13rem; overflow-y: auto/);
 assert.match(css,/\.sim-clock \{[^}]*font-variant-numeric: tabular-nums/);assert.match(css,/\.sim-progress > div \{ transition: none/);
});
for(const dark of [false,true])test(`Simulados: contraste ${dark?'escuro':'claro'} preserva AA e limites de controles`,()=>{
 const t=themeTokens(dark);for(const [fg,bg,min] of [['foreground','card',4.5],['muted-foreground','card',4.5],['primary-foreground','primary',4.5],['foreground','secondary',4.5],['warning','warning-bg',4.5],['error','error-bg',4.5],['success','success-bg',4.5],['input','card',3],['ring','card',3],['primary','secondary',3]] as const)assert.ok(contrast(t[fg],t[bg])>=min,`${fg}/${bg}`);
});
