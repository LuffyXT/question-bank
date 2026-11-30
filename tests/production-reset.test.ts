import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

test("reset autorizado preserva cinco disciplinas, schema e integridade",()=>{
  const db=new DatabaseSync(":memory:");
  try{
    db.exec("PRAGMA foreign_keys=ON");
    for(const file of readdirSync("drizzle").filter((file)=>file.endsWith(".sql")).sort())
      db.exec(readFileSync(`drizzle/${file}`,"utf8"));
    const names=["Língua Portuguesa","Matemática","Informática","Direito Administrativo","Legislação Local","Disciplina de teste"];
    for(const [i,name] of names.entries())db.prepare("INSERT INTO disciplines(name,slug) VALUES (?,?)").run(name,`qa-${i}`);
    const temporary=Number(db.prepare("SELECT id FROM disciplines WHERE name='Disciplina de teste'").get()?.id);
    db.prepare("INSERT INTO topics(discipline_id,name) VALUES (?,'Assunto de teste')").run(temporary);
    db.prepare("INSERT INTO questions(statement,discipline_id) VALUES ('Questão de teste',?)").run(temporary);
    db.exec("INSERT INTO question_options(question_id,label,content,position) VALUES (1,'A','Sim',0)");
    db.exec("INSERT INTO imports(original_name,file_type) VALUES ('qa.txt','text/plain')");
    db.exec("INSERT INTO import_candidates(import_id,statement,confirmed_question_id) VALUES (1,'Candidata',1)");
    db.exec("INSERT INTO import_candidate_options(candidate_id,label,content,position) VALUES (1,'A','Sim',0)");
    db.exec("INSERT INTO media_assets(question_id,object_key,original_name,mime_type,size_bytes) VALUES (1,'questions/1/12345678-1234-1234-1234-123456789abc.png','qa.png','image/png',10)");
    db.exec(readFileSync("scripts/production-reset.sql","utf8"));
    const actual=db.prepare("SELECT name FROM disciplines ORDER BY name").all().map((row)=>row.name);
    assert.deepEqual(actual,names.slice(0,5).sort());
    for(const table of ["attempts","base_texts","catalog_entities","import_base_texts","import_candidate_options","import_candidates","imports","media_assets","question_options","question_review_marks","question_transcription_audits","questions","simulation_questions","simulations","subtopics","technical_logs","topics"])
      assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n,0,table);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='questions'").get());
  }finally{db.close();}
});
