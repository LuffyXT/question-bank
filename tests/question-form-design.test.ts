import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {postcss,themeTokens,contrast} from './helpers/design-theme.ts';
const css=readFileSync('components/question-form.css','utf8');
test('Formulário: CSS local usa tokens existentes e grades adaptáveis sem alturas fixas de leitura',async()=>{assert.ok((await postcss([]).process(css,{from:'components/question-form.css'})).css);const global=readFileSync('app/globals.css','utf8');for(const [,t]of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${t}:`),t);assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|position:\s*(fixed|sticky)|transition-all|\[data-question-form\] button\s*\{|max-height:\s*\d+rem/);assert.match(css,/resize: vertical/);assert.match(css,/white-space: pre-wrap/);assert.match(css,/max-width: 24rem/);assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/\.qf-check-field[^}]+min-height: var\(--control-touch-height\)/);});
for(const dark of [false,true])test(`Formulário: contraste Papel/Carbono/Ardósia ${dark?'escuro':'claro'}`,()=>{const t=themeTokens(dark);for(const[a,b,min]of [['foreground','background',4.5],['muted-foreground','background',4.5],['foreground','muted',4.5],['primary','background',4.5],['error','error-bg',4.5],['input','background',3],['ring','background',3]]as const)assert.ok(contrast(t[a],t[b])>=min,`${a}/${b}`);});
