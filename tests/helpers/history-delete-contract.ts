import assert from "node:assert/strict";
import ts from "typescript";

// Keep historical protections, including the whole removePending body, after
// normalizing ONLY its two authorized scope-field expressions. The confirmation
// state/wrapper is tested through the actual request payloads in DOM tests.
function historyStableSource(text:string){
 const sf=ts.createSourceFile("history.tsx",text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 return sf.statements.map(node=>{
  if(!ts.isFunctionDeclaration(node)||node.name?.text!=="HistoryTable")return node.getText(sf);
  return node.body!.statements.filter(statement=>{
   if(ts.isFunctionDeclaration(statement)&&statement.name?.text==="setPending")return false;
   if(ts.isVariableStatement(statement)&&statement.declarationList.declarations.some(d=>ts.isArrayBindingPattern(d.name)&&d.name.elements[0]?.getText(sf)==="pending"))return false;
   return true;
  }).map(n=>n.getText(sf).replace("disciplineId:pending.disciplineId,result:pending.result",'disciplineId:discipline==="all"?null:Number(discipline),result:result==="all"?null:result'));
 });
}
export function assertHistoryOutsideDeletion(current:string,previous:string){assert.deepEqual(historyStableSource(current),historyStableSource(previous));}
export function assertAttemptsOutsideDeletion(current:string,previous:string){
 const stable=(text:string)=>{const sf=ts.createSourceFile("attempts.ts",text,ts.ScriptTarget.Latest,true);return sf.statements.filter(n=>!ts.isFunctionDeclaration(n)||n.name?.text!=="DELETE").map(n=>n.getText(sf));};
 assert.deepEqual(stable(current),stable(previous));
}
export function assertWorkerHistoryTestAddition(current:string,previous:string){
 const sf=ts.createSourceFile("worker-test.ts",current,ts.ScriptTarget.Latest,true);let addition:ts.ExpressionStatement|undefined;
 function walk(n:ts.Node){
  const call=ts.isExpressionStatement(n)?(ts.isAwaitExpression(n.expression)?n.expression.expression:n.expression):undefined;
  if(ts.isExpressionStatement(n)&&call&&ts.isCallExpression(call)&&call.expression.getText(sf)==="t.test"&&call.arguments[0]&&ts.isStringLiteral(call.arguments[0])&&call.arguments[0].text==="Histórico 13B.1 pelo Worker compilado: contagem, conflito e rollback"){
   assert.equal(addition,undefined);addition=n;
  }
  ts.forEachChild(n,walk);
 }
 walk(sf);assert.ok(addition,"One additional history integration case is required");
 const stripped=current.slice(0,addition.getFullStart())+current.slice(addition.end);
 const tokens=(text:string)=>{const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,text),out:string[]=[];while(scanner.scan()!==ts.SyntaxKind.EndOfFileToken)out.push(scanner.getTokenText());return out;};
 assert.deepEqual(tokens(stripped),tokens(previous),"All previous Worker integration cases, including 9C, must stay unchanged");
}
