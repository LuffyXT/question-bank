import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import ts from 'typescript';
import {themeTokens,contrast,postcss} from './helpers/design-theme.ts';
const snapshot=JSON.parse(readFileSync('tests/fixtures/simulations-engine.json','utf8'));
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
for(const [file,expected] of Object.entries(snapshot.files) as [string,{engine:string;handlers:string}][])test(`Simulados: engine e callbacks idênticos ao checkpoint em ${file}`,()=>{
 const source=readFileSync(file,'utf8'),sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let prefix='';const handlers:string[]=[];
 function walk(n:ts.Node){
  if(ts.isFunctionDeclaration(n)&&n.name&&['SimulationBuilder','SimulationRunner','SimulationHistory'].includes(n.name.text)){
   prefix=n.body!.statements.filter(s=>!ts.isReturnStatement(s)&&!(ts.isIfStatement(s)&&s.getText(sf).startsWith('if (loading)'))).filter(s=>!(n.name!.text==='SimulationRunner'&&(s.getText(sf).startsWith('if (error')||s.getText(sf).startsWith('const finished')))).map(s=>s.getText(sf)).join('\n');
  }
  if(ts.isJsxAttribute(n)&&['onChange','onCheckedChange','onValueChange','onClick','onOpenChange'].includes(n.name.getText(sf))&&n.initializer&&ts.isJsxExpression(n.initializer)&&n.initializer.expression)handlers.push(n.initializer.expression.getText(sf));
  ts.forEachChild(n,walk);
 }
 walk(sf);assert.equal(hash(prefix),expected.engine);assert.equal(hash(JSON.stringify(handlers.sort())),expected.handlers);
});
test('Simulados: CSS, engine Resolver, shell, store, API e regras de servidor permanecem idênticos à base',()=>{
 for(const file of ['app/globals.css','components/question-solver.tsx','components/app-shell.tsx','components/dashboard.tsx','components/reading-settings.tsx','lib/reading-preferences.ts','lib/server/simulations.ts','lib/types.ts'])assert.equal(readFileSync(file,'utf8'),execFileSync('git',['show',`${snapshot.base}:${file}`],{encoding:'utf8'}),file);
 const current=readFileSync('components/simulation-runner.tsx','utf8'),previous=execFileSync('git',['show',`${snapshot.base}:components/simulation-runner.tsx`],{encoding:'utf8'});
 const totals=(s:string)=>s.slice(s.indexOf('  const byDiscipline='),s.indexOf('  return ',s.indexOf('function FinalSummary')));
 assert.equal(totals(current),totals(previous));
});
test('Simulados: estilos locais compilam, só usam tokens existentes e não bloqueiam leitura/rolagem',async()=>{
 const css=readFileSync('components/simulations.css','utf8'),global=readFileSync('app/globals.css','utf8')+readFileSync('components/simulation-history.tsx','utf8');
 await postcss([]).process(css,{from:'components/simulations.css'});
 for(const [,token] of css.matchAll(/var\(--([\w-]+)\)/g))assert.ok(global.includes(`--${token}:`),token);
 assert.doesNotMatch(css,/#[a-f\d]{3,8}\b|68ch|position:\s*(fixed|sticky)|transition-all|animation:\s*(?!none)[a-z]/);
 assert.match(css,/\[data-simulation-runner\] \{ max-width: 100%/);assert.match(css,/max-height: 13rem; overflow-y: auto/);
 assert.match(css,/\.sim-clock \{[^}]*font-variant-numeric: tabular-nums/);assert.match(css,/\.sim-progress > div \{ transition: none/);
});
for(const dark of [false,true])test(`Simulados: contraste ${dark?'escuro':'claro'} preserva AA e limites de controles`,()=>{
 const t=themeTokens(dark);for(const [fg,bg,min] of [['foreground','card',4.5],['muted-foreground','card',4.5],['primary-foreground','primary',4.5],['foreground','secondary',4.5],['warning','warning-bg',4.5],['error','error-bg',4.5],['success','success-bg',4.5],['input','card',3],['ring','card',3],['primary','secondary',3]] as const)assert.ok(contrast(t[fg],t[bg])>=min,`${fg}/${bg}`);
});
