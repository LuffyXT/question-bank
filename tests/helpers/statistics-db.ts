import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {createUiLoader} from "./ui-module.ts";
// Disposable in-memory SQLite only. No Wrangler, remote database or Worker execution.
export function statisticsDb(){
 const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON");for(const f of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync(`drizzle/${f}`,"utf8"));
 const queries:Array<{sql:string;values:unknown[]}>=[];function prepare(sql:string,values:unknown[]=[]){return {bind:(...values:unknown[])=>prepare(sql,values),execute:()=>{queries.push({sql,values});return {results:db.prepare(sql).all(...values as [])};}};}
 const d1={prepare,batch:async(items:ReturnType<typeof prepare>[])=>items.map(s=>s.execute())};const load=createUiLoader({"@/db":{getD1:()=>d1}});
 db.exec("INSERT INTO disciplines(id,name,slug) VALUES(1,'Direito Administrativo','direito'),(2,'Língua Portuguesa','portugues'); INSERT INTO topics(id,discipline_id,name) VALUES(11,1,'Atos administrativos'),(12,1,'Licitações'),(21,2,'Concordância');");
 let nextId=0;function question(extra:{discipline?:number;topic?:number|null;subtopic?:string|null;status?:string;answer?:string|null;source?:string}={}){const id=++nextId;db.prepare("INSERT INTO questions(id,statement,discipline_id,topic_id,subtopic,status,answer_key,source_type) VALUES(?,'Fixture local de estatísticas',?,?,?,?,?,?)").run(id,extra.discipline??1,extra.topic===undefined?11:extra.topic,extra.subtopic??null,extra.status??"Ativa",extra.answer===undefined?"A":extra.answer,extra.source??"Manual");return id;}
 function attempt(q:number,correct:number|null=1,confidence="Seguro",result="ACERTO",date="2026-10-19 12:00:00"){db.prepare("INSERT INTO attempts(question_id,is_correct,confidence,result,answered_at) VALUES(?,?,?,?,?)").run(q,correct,confidence,result,date);}
 return {db,queries,question,attempt,service:(path="lib/server/statistics.ts")=>load<typeof import("../../lib/server/statistics")>(path),close:()=>db.close()};
}
