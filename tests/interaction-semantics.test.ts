import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

function sourceFiles(directory:string):string[]{
  return readdirSync(directory,{withFileTypes:true}).flatMap((entry)=>entry.isDirectory()?sourceFiles(join(directory,entry.name)):entry.name.endsWith(".tsx")?[join(directory,entry.name)]:[]);
}

test("controles de navegação são links e botões nativos declaram seu tipo",()=>{
  const files=[...sourceFiles("components"),...sourceFiles("app")].filter((file)=>!file.includes("/ui/"));
  const problems:string[]=[];
  for(const file of files){
    const contents=readFileSync(file,"utf8");
    const ast=ts.createSourceFile(file,contents,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    if (/from ["']next\/link["']|router\.push\s*\(/.test(contents))problems.push(`${file}: navegação por router/Link`);
    function visit(node:ts.Node){
      if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
        const tag=node.tagName.getText(ast);
        if(tag==="button"&&!node.attributes.properties.some((attribute)=>ts.isJsxAttribute(attribute)&&attribute.name.getText(ast)==="type"))problems.push(`${file}: botão sem type`);
        if(tag==="a"&&node.attributes.properties.some((attribute)=>ts.isJsxAttribute(attribute)&&attribute.name.getText(ast)==="onClick"))problems.push(`${file}: link de ação`);
      }
      ts.forEachChild(node,visit);
    }
    visit(ast);
  }
  assert.deepEqual(problems,[]);
  for(const component of ["shell/app-shell","bank/question-bank","import/question-importer","mock-exams/simulation-builder"]){
    const source=readFileSync(`components/${component}.tsx`,"utf8");
    assert.doesNotMatch(source,/from "next\/link"/,`${component} deve manter navegação nativa`);
  }
  const button=readFileSync("components/ui/button.tsx","utf8");
  assert.match(button,/props\.type\s*\?\?\s*"button"/);
});
