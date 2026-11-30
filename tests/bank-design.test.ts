import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import ts from 'typescript';
import {postcss,themeTokens,contrast} from './helpers/design-theme.ts';
const source=readFileSync('components/question-bank.tsx','utf8'),css=readFileSync('components/question-bank.css','utf8');
const snapshot=JSON.parse(readFileSync('tests/fixtures/bank-engine.json','utf8'));
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
test('Banco: estados, efeitos, requisições, mutações e callbacks preservados literalmente',()=>{
 const sf=ts.createSourceFile('bank.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),engines:Record<string,string>={},handlers:string[]=[];
 function walk(n:ts.Node){if(ts.isFunctionDeclaration(n)&&['QuestionBank','QuestionDetail'].includes(n.name?.text??''))engines[n.name!.text]=hash(n.body!.statements.filter(s=>!ts.isReturnStatement(s)).map(s=>s.getText(sf)).join('\n'));if(ts.isJsxAttribute(n)&&['onClick','onChange','onValueChange','onCheckedChange','onOpenChange','onSubmit'].includes(n.name.getText(sf))&&n.initializer&&ts.isJsxExpression(n.initializer)&&n.initializer.expression)handlers.push(n.initializer.expression.getText(sf));ts.forEachChild(n,walk);}walk(sf);assert.deepEqual(engines,snapshot.engines);assert.equal(hash(JSON.stringify(handlers.sort())),snapshot.handlers);
});
// Etapa 7 authorizes the form: keep the Etapa 6 isolation assertion at its approved checkpoint.
test('Banco: componentes compartilhados e demais etapas não mudaram',()=>{
 for(const path of ['app/globals.css','components/ui/checkbox.tsx','components/ui/table.tsx','components/ui/sheet.tsx','components/media-gallery.tsx','components/catalog-multi-filter.tsx','components/question-form.tsx','components/app-shell.tsx','components/dashboard.tsx','components/question-solver.tsx','components/simulation-runner.tsx','components/simulation-builder.tsx','components/simulations.css','lib/reading-preferences.ts','lib/server/questions.ts','lib/server/deletion.ts'])assert.equal(path==='components/question-form.tsx'?execFileSync('git',['show',`17209960a96c10b141b2574ab1bcf1947e0f394c:${path}`],{encoding:'utf8'}):readFileSync(path,'utf8'),execFileSync('git',['show',`${snapshot.base}:${path}`],{encoding:'utf8'}),path);
});
test('Banco: CSS local compila, mantém tokens e não impõe geometria de ação aos checkboxes',async()=>{
 const r=await postcss([]).process(css,{from:'components/question-bank.css'});assert.ok(r.css);const global=readFileSync('app/globals.css','utf8')+source;
 for(const [,token] of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${token}:`),token);
 assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|max-width:\s*68ch|position:\s*sticky|transition-all/);assert.doesNotMatch(css,/\[data-question-bank\] button\s*\{/);
 assert.match(css,/label:has\(> \[data-slot=checkbox\]\) \{ min-height: var\(--control-touch-height\)/);
 assert.match(css,/\[data-bank-detail\] \{ width: min\(52rem,100%\); max-width: 100%/);
 assert.match(css,/@container bank \(max-width: 55rem\)/);
 assert.match(css,/\.bank-detail-prose \{ white-space: pre-wrap; overflow-wrap: anywhere/);
 assert.match(source,/attemptCount \?\? "—"/);assert.match(source,/error \? "Contagem indisponível"/);
});
for(const dark of [false,true])test(`Banco: contraste ${dark?'escuro':'claro'} de texto, seleção, alertas e foco`,()=>{
 const t=themeTokens(dark);for(const [a,b,min] of [['foreground','card',4.5],['muted-foreground','card',4.5],['foreground','secondary',4.5],['warning','card',4.5],['error','error-bg',4.5],['info','info-bg',4.5],['primary-foreground','primary',4.5],['input','card',3],['ring','card',3]] as const)assert.ok(contrast(t[a],t[b])>=min,`${a}/${b}`);
});
