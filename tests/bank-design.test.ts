import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {postcss,themeTokens,contrast} from './helpers/design-theme.ts';
const source=readFileSync('components/bank/question-bank.tsx','utf8'),css=readFileSync('components/bank/question-bank.css','utf8');
// Etapa 7 authorizes the form: keep the Etapa 6 isolation assertion at its approved checkpoint.
test('Banco: CSS local compila, mantém tokens e não impõe geometria de ação aos checkboxes',async()=>{
 const r=await postcss([]).process(css,{from:'components/bank/question-bank.css'});assert.ok(r.css);const global=readFileSync('app/globals.css','utf8')+source;
 for(const [,token] of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${token}:`),token);
 assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|max-width:\s*68ch|position:\s*sticky|transition-all/);assert.doesNotMatch(css,/\[data-question-bank\] button\s*\{/);
 assert.match(css,/label:has\(> \[data-slot=checkbox\]\) \{ min-height: var\(--control-touch-height\)/);
 assert.match(css,/\[data-bank-detail\] \{ width: min\(52rem,100%\); max-width: 100%/);
 assert.match(css,/@container bank \(max-width: 55rem\)/);
 assert.match(css,/\.bank-detail-prose \{ white-space: pre-wrap; overflow-wrap: anywhere/);
 assert.match(source,/attemptCount \?\? "—"/);assert.match(source,/error \? B\.countUnavailable/);
});
for(const dark of [false,true])test(`Banco: contraste ${dark?'escuro':'claro'} de texto, seleção, alertas e foco`,()=>{
 const t=themeTokens(dark);for(const [a,b,min] of [['foreground','card',4.5],['muted-foreground','card',4.5],['foreground','secondary',4.5],['warning','card',4.5],['error','error-bg',4.5],['info','info-bg',4.5],['primary-foreground','primary',4.5],['input','card',3],['ring','card',3]] as const)assert.ok(contrast(t[a],t[b])>=min,`${a}/${b}`);
});
