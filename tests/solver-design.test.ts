import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { compiledDesignCss, themeTokens, contrast } from "./helpers/design-theme.ts";
const source = readFileSync("components/question-solver.tsx", "utf8");
const css = readFileSync("app/globals.css", "utf8");
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const snapshot = JSON.parse(readFileSync("tests/fixtures/solver-engine.json", "utf8"));

test("Resolver preserva byte a byte engine, requisições, handlers de filtros e conteúdo CSS anterior", () => {
  assert.equal(hash(source.slice(source.indexOf("  const readingPreferences"), source.indexOf("  if (!sessionStarted) {"))), snapshot.prefix);
  const start = source.indexOf("function ContinuousStudyCard");
  assert.equal(hash(source.slice(source.indexOf("  const [selectedOption,setSelectedOption]",start),source.indexOf("  return <Card",start))),snapshot.continuous);
  const sf = ts.createSourceFile("solver.tsx",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const handlers: string[]=[];
  function walk(n: ts.Node) {if(ts.isJsxAttribute(n)&&["onChange","onCheckedChange","onValueChange","onAnswered","onReset"].includes(n.name.getText(sf))&&n.initializer&&ts.isJsxExpression(n.initializer)&&n.initializer.expression)handlers.push(n.initializer.expression.getText(sf));ts.forEachChild(n,walk);}
  walk(sf);assert.equal(hash(JSON.stringify(handlers.sort())),snapshot.handlers);
  const marker=css.indexOf("\n/* Resolver only:");assert.ok(marker>0);assert.equal(hash(css.slice(0,marker)+css.slice(css.indexOf("\n/* Dashboard composition.",marker))),snapshot.globalCss);
});

test("Resolver mantém guardas explícitas de gabarito, comentário e cálculo de conclusão", () => {
  assert.match(source,/const correctOption = result && result.answerKey === option.label/);
  assert.match(source,/const isCorrect=result\?\.answerKey===option.label/);
  assert.match(source,/const \[commentOpen, setCommentOpen\] = useState\(false\)/);
  assert.match(source,/commentOpen \? <div className="mt-4">/);
  assert.match(source,/const accuracy = answered \? Math.round\(\(correct \/ answered\) \* 100\) : 0/);
});

test("Resolver preserva largura v38, espaçamento v35, alinhamento e isolamento de Simulados",async()=>{
  assert.match(css,/\.question-reading \.study-prose \{ max-width: 100%; \}/);
  assert.match(css,/\[data-solver-session\]\.study-page \{ max-width: 100%;/);
  assert.match(css,/\[data-solver-session\] \.study-base:first-child \{ padding-top: 0; border-top: 0;/);
  assert.match(css,/grid-template-columns: auto 1.75rem minmax\(0,1fr\)/);
  const added=css.split("/* Resolver only:")[1].split("/* Dashboard composition.")[0];
  assert.doesNotMatch(added, /#[a-f\d]{3,8}\b|max-width: 68ch|animation|transition-all/);
  const compiled=(await compiledDesignCss()).css;
  assert.match(compiled,/\[data-solver-session\] \.solver-progress > div[^}]*transition: none/);
  assert.match(compiled,/\[data-solver-session\] \.answer-option[^}]*transition: none/);
  assert.match(compiled,/@container solver \(min-width: 38rem\)/);
});

for(const dark of [false,true])test(`contraste Resolver ${dark?"escuro":"claro"}: leitura, seleção, feedback e foco`,()=>{
  const t=themeTokens(dark);
  for(const [fg,bg,min] of [["foreground","card",4.5],["foreground","secondary",4.5],["muted-foreground","card",4.5],["success","success-bg",4.5],["error","error-bg",4.5],["warning","warning-bg",4.5],["muted-foreground","muted",4.5],["input","card",3],["primary","secondary",3],["ring","card",3],["ring","secondary",3]] as const)assert.ok(contrast(t[fg],t[bg])>=min,`${fg}/${bg}`);
});
