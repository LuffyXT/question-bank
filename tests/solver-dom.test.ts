import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { act } from "react";
import { solverQuestion, longSolverQuestion, literalBase, literalStatement, literalComment } from "./fixtures/solver.ts";
import { solverEnv, solverDocument as d, solverElement as el, mountSolver, closeSolver, checkLabel, clickText, answerOption, certainty, clickElement, keyElement, selectValue, setInput, readingPreferencesStore } from "./helpers/solver-dom.ts";

afterEach(closeSolver); after(()=>solverEnv.cleanup());
const text=()=>d.querySelector("#test-root")!.textContent??"";
const field=(legend:string)=>[...d.querySelectorAll("fieldset")].find(x=>x.querySelector("legend")?.textContent===legend)!;
const query=(url:string)=>new URL(url,"https://fixture.test").searchParams;

test("Resolver: contador usa total da API e zero/inválidos desabilitam início",async()=>{
  await mountSolver({count:321}); assert.match(text(),/321 questões disponíveis/);
  await setInput('[aria-label="Quantidade de questões"]',"101");assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
  await mountSolver({count:0});assert.match(text(),/0 questões disponíveis/);assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
});

test("Resolver: multisseleção hierárquica remove filhos incompatíveis ao mudar disciplinas e assuntos",async()=>{
  const h=await mountSolver();
  await clickElement(el('input[name="study-disciplines"]:not(:checked)'));
  await checkLabel("Língua Portuguesa");await checkLabel("Direito Constitucional");
  await checkLabel("Língua Portuguesa · Concordância verbal");await checkLabel("Língua Portuguesa · Regência");await checkLabel("Direito Constitucional · Direitos fundamentais");
  await checkLabel("Sujeito composto");await checkLabel("Verbos transitivos");await checkLabel("Garantias individuais");
  let p=query(h.counts().at(-1)!.url);assert.equal(p.get("disciplineIds"),"1,2");assert.equal(p.get("topicIds"),"11,12,21");assert.equal(p.get("subtopicIds"),"111,121,211");
  await checkLabel("Língua Portuguesa");p=query(h.counts().at(-1)!.url);assert.equal(p.get("topicIds"),"21");assert.equal(p.get("subtopicIds"),"211");
  assert.equal(field("Assuntos (opcional)").querySelectorAll('[role="checkbox"]').length,1);
  await checkLabel("Direito Constitucional · Direitos fundamentais");p=query(h.counts().at(-1)!.url);assert.equal(p.has("subtopicIds"),false);
  assert.match(field("Subassuntos (opcional)").textContent??"",/Selecione um assunto/);
});

test("Resolver: bancas/órgãos/concursos/anos mantêm multisseleção independente e anos do catálogo",async()=>{
  const h=await mountSolver(); el<HTMLDetailsElement>(".solver-optional").open=true;
  for(const name of ["Banca de referência","Banca municipal","Prefeitura Municipal","Concurso de referência","2026","2023"])await checkLabel(name);
  let p=query(h.counts().at(-1)!.url);assert.equal(p.get("boardIds"),"3,4");assert.equal(p.get("organizationIds"),"5");assert.equal(p.get("contestIds"),"7");assert.equal(p.get("years"),"2026,2023");
  await checkLabel("Prefeitura Municipal");p=query(h.counts().at(-1)!.url);assert.equal(p.get("contestIds"),"7");
  assert.match(d.querySelector(".solver-optional > summary")?.textContent??"",/Com filtros selecionados/);
  assert.equal(d.querySelector('.solver-optional input[value="2025"]'),null);
});

test("Resolver: comentário, oficiais, revisão e quantidade seguem para a fila sem novos critérios",async()=>{
  const h=await mountSolver();el<HTMLDetailsElement>(".solver-optional").open=true;
  await selectValue("Comentário","Com comentário");
  const restrictions=[...d.querySelectorAll<HTMLElement>('.solver-restriction [role="checkbox"]')];
  await clickElement(restrictions[0]);await clickElement(restrictions[1]);
  const p=query(h.counts().at(-1)!.url);assert.equal(p.get("review"),"1");assert.equal(p.get("sourceType"),"Oficial");assert.equal(p.get("comment"),"with");
  await clickText("Iniciar questões");const session=query(h.requests.find(r=>r.url.includes("session=1"))!.url);
  assert.equal(session.get("quantity"),"1");assert.equal(session.get("random"),"1");assert.equal(session.get("comment"),"with");assert.equal(session.get("sourceType"),"Oficial");
});

test("Resolver: alternativa selecionada não antecipa gabarito, comentário ou POST",async()=>{
  const h=await mountSolver();await clickText("Iniciar questões");await answerOption("A");
  assert.equal(d.querySelectorAll('[data-answer-state="selected"]').length,1);assert.equal(d.querySelectorAll('[data-answer-state="correct"], [data-answer-state="incorrect"], .solver-correction').length,0);
  assert.equal(text().includes(literalComment),false);assert.equal(text().includes("Gabarito:"),false);assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,0);
  assert.equal(d.querySelectorAll('.answer-option [role="radio"][disabled]').length,0);
});

for(const [label,conf,result,tone] of [["B","Seguro","ACERTO","tone-success"],["B","Dúvida","ACERTO COM DÚVIDA","tone-warning"],["B","Chute","ACERTO POR CHUTE","tone-warning"],["A","Seguro","ERRO","tone-error"]]){
  test(`Resolver: confirmação ${result} preserva payload e revela correção apenas depois`,async()=>{
    const h=await mountSolver({holdAnswer:true});await clickText("Iniciar questões");await answerOption(label);await certainty(conf);await clickText("Confirmar resposta");
    assert.equal(d.querySelector(".solver-correction"),null);assert.equal(el<HTMLButtonElement>('.solver-question-actions button:last-child').disabled,true);
    const post=h.requests.find(r=>r.url==="/api/attempts")!;assert.deepEqual(JSON.parse(String(post.init?.body)),{questionId:401,selectedOption:label,confidence:conf,sessionType:"Estudo"});
    await h.releaseAnswer();assert.match(el(".solver-correction").textContent??"",new RegExp(`Resultado: ${result}`));assert.ok(el(".solver-correction").querySelector(`.${tone}`));
    assert.equal(d.querySelectorAll('.answer-option [role="radio"][disabled]').length,3);assert.equal(d.querySelector('[data-answer-state="correct"] .answer-marker')?.textContent,"B)");
    assert.equal(text().includes(literalComment),false);await clickText("Ver comentário");assert.equal(el('.study-comment .study-prose').textContent,literalComment);assert.equal(d.querySelector("script"),null);
  });
}

test("Resolver: branco envia opção nula e certeza Branco; finalização preserva aproveitamento e reinício",async()=>{
  const h=await mountSolver();await clickText("Iniciar questões");await clickText("Deixar em branco");
  assert.deepEqual(JSON.parse(String(h.requests.find(r=>r.url==="/api/attempts")!.init?.body)),{questionId:401,selectedOption:null,confidence:"Branco",sessionType:"Estudo"});
  assert.match(el(".solver-correction .tone-neutral").textContent??"",/BRANCO/);
  await clickText("Próxima questão");assert.match(text(),/Sessão concluída/);assert.match(text(),/0%/);
  assert.equal(d.querySelector('a[href="/historico"]')?.textContent?.includes("Ver histórico"),true);
  await clickText("Nova sessão");assert.ok(d.querySelector(".solver-setup"));
});

test("Resolver: literalidade, texto-base e mídias preservam ordem e referência",async()=>{
  await mountSolver();await clickText("Iniciar questões");
  assert.equal(el('.study-base .study-prose').textContent,literalBase);assert.equal(el('.solver-question-content > .study-prose').textContent,literalStatement);
  assert.equal(el('.study-base h2').textContent,solverQuestion.baseTextTitle);
  assert.deepEqual([...d.querySelectorAll('.solver-question img')].map(i=>i.getAttribute("src")),["/api/media/902","/api/media/901"]);
  assert.deepEqual([...d.querySelectorAll('.solver-question a[target="_blank"]')].map(i=>i.getAttribute("href")),["/api/media/902","/api/media/901"]);
});

test("Resolver: 20px/Serifada/Amplo ficam no wrapper de leitura e sobrevivem ao recolhimento",async()=>{
  const h=await mountSolver({shell:true});await clickText("Iniciar questões");await answerOption("A");
  await act(async()=>{readingPreferencesStore.update({size:3,font:"serif",spacing:"wide"});});
  const session=el("[data-solver-session]"), question=el(".solver-question");
  await clickElement(el('[data-slot="sidebar-trigger"]'));
  for(const width of [1024,768,390,320,1440])await act(async()=>{solverEnv.resize(width);});
  assert.equal(el("[data-solver-session]"),session);assert.equal(el(".solver-question"),question);assert.equal(d.querySelectorAll('[data-answer-state="selected"]').length,1);
  assert.equal(session.style.getPropertyValue("--question-font-size"),"20px");assert.equal(session.style.getPropertyValue("--question-line-height"),"1.8");
  assert.match(session.style.getPropertyValue("--question-font-family"),/Georgia/);
  assert.equal(el('[data-slot="sidebar-trigger"]').style.getPropertyValue("--question-font-size"),"");
  assert.equal(h.requests.filter(r=>r.url.includes("session=1")).length,1);
  assert.match(solverEnv.window.localStorage.getItem("banco-questoes:reading:v1")??"",/serif/);
});

test("Resolver: fonte grande usa controles reais de leitura e restaura padrões",async()=>{
  await mountSolver();await clickText("Iniciar questões");await clickElement(el('[aria-label="Ajustes de leitura"]'));
  await clickElement(el('[aria-label="Aumentar tamanho do texto"]'));await clickElement(el('[aria-label="Aumentar tamanho do texto"]'));
  await clickText("Serifada");await clickText("Amplo");assert.equal(el("[data-solver-session]").style.getPropertyValue("--question-font-size"),"20px");
  await clickText("Restaurar padrão");assert.equal(el("[data-solver-session]").style.getPropertyValue("--question-font-size"),"16px");
});

test("Resolver: alternativas numerosas e multilinha mantêm conteúdo literal e nenhum estado corretivo inicial",async()=>{
  await mountSolver({question:longSolverQuestion});await clickText("Iniciar questões");
  assert.equal(d.querySelectorAll(".answer-option").length,8);assert.equal(d.querySelectorAll('[data-answer-state="normal"]').length,8);
  assert.deepEqual([...d.querySelectorAll(".answer-content")].map(x=>x.textContent),longSolverQuestion.options!.map(x=>x.content));
  for(const name of [longSolverQuestion.board,longSolverQuestion.role,longSolverQuestion.contest])assert.ok(text().includes(name!));
});

test("Resolver: falhas de contagem/carga/gravação não inventam questão ou resultado",async()=>{
  await mountSolver({countError:true});assert.match(text(),/Falha de contagem local/);assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
  await mountSolver({loadError:true});await clickText("Iniciar questões");assert.match(text(),/Falha ao carregar questão local/);assert.equal(d.querySelector(".solver-question"),null);
  const h=await mountSolver({answerError:true});await clickText("Iniciar questões");await answerOption("B");await clickText("Confirmar resposta");assert.ok(h.notices.includes("Falha de gravação local"));assert.equal(d.querySelector(".solver-correction"),null);
});

test("Resolver: loading e fila vazia permanecem estados independentes",async()=>{
  const h=await mountSolver({holdQuestion:true});await clickText("Iniciar questões");assert.match(el(".solver-loading").textContent??"",/Carregando questões/);assert.equal(d.querySelector(".solver-question"),null);await h.releaseQuestion();assert.ok(d.querySelector(".solver-question"));
  await mountSolver({empty:true});await clickText("Iniciar questões");assert.match(text(),/Sessão concluída/);assert.equal(d.querySelector(".solver-question"),null);
});

test("Resolver: lista contínua conserva batch, respostas independentes e bloqueio de duplicação",async()=>{
  const h=await mountSolver({query:"quantity=2",holdAnswer:true});await selectValue("Visualização","Lista contínua");await clickText("Iniciar questões");
  const batch=query(h.requests.find(r=>r.url.includes("batch=1"))!.url);assert.equal(batch.get("ids"),"401,402");
  const cards=[...d.querySelectorAll<HTMLElement>(".solver-question")];assert.equal(cards.length,2);
  await answerOption("A",cards[0]);await certainty("Chute",cards[0]);const confirm=[...cards[0].querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="Confirmar resposta")!;
  await act(async()=>{confirm.click();confirm.click();});
  assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,1);assert.equal(cards[0].querySelector(".solver-correction"),null);await h.releaseAnswer();
  assert.ok(cards[0].querySelector('[data-answer-state="correct"]'));assert.equal(cards[1].querySelector(".solver-correction"),null);
  assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,1);
  await answerOption("B",cards[1]);await clickElement([...cards[1].querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="Confirmar resposta")!);
  await h.releaseAnswer();assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,2);await clickText("Encerrar estudo");assert.match(text(),/Sessão concluída/);
});

 test("Resolver: filas Caderno/Revisão por URL preservam IDs, ordem e tipo de sessão",async()=>{
  for(const mode of ["Caderno","Revisão recomendada"]){
    const h=await mountSolver({query:`ids=401,402&mode=${encodeURIComponent(mode)}&autostart=1`});
    assert.ok(d.querySelector(".solver-question"));assert.equal(h.requests.some(r=>r.url.includes("session=1")),false);
    await answerOption("B");await clickText("Confirmar resposta");
    const post=h.requests.find(r=>r.url==="/api/attempts")!;assert.equal(JSON.parse(String(post.init?.body)).sessionType,mode);
    await clickText("Próxima questão");const load=h.requests.filter(r=>r.url.includes("/api/questions?")&&!r.url.includes("count=1")).at(-1)!;
    assert.equal(query(load.url).get("ids"),"401,402");assert.equal(query(load.url).get("exclude"),"401");
  }
});

test("Resolver: ausência de gabarito/anulação só aparece depois da confirmação",async()=>{
  await mountSolver({question:{...solverQuestion,answerKey:"ANULADA"}});await clickText("Iniciar questões");
  assert.equal(text().includes("ANULADA"),false);await answerOption("B");await clickText("Confirmar resposta");
  assert.match(el(".solver-correction .tone-neutral").textContent??"",/SEM GABARITO/);assert.match(el(".solver-correction").textContent??"",/ANULADA/);
});

test("Resolver: teclado opera alternativas sem revelar gabarito",async()=>{
  await mountSolver();await clickText("Iniciar questões");
  const radio=el('[aria-label="Alternativas"] [role="radio"][value="A"]');
  await act(async()=>{radio.focus();});await keyElement(radio,"ArrowRight");
  assert.equal(d.activeElement?.getAttribute("value"),"B");
  assert.equal(d.querySelectorAll('[data-answer-state="correct"]').length,0);
  assert.equal(text().includes("Gabarito:"),false);
});

const progressText=()=>el(".solver-session-toolbar").textContent??"";
const deletions=(h:Awaited<ReturnType<typeof mountSolver>>)=>h.requests.filter(r=>r.init?.method==="DELETE").map(r=>r.url);
test("Resolver: Editar leva à página de edição e Excluir usa o diálogo compartilhado, avançando a fila",async()=>{
  const h=await mountSolver({query:"quantity=2"});await clickText("Iniciar questões");
  assert.equal(el<HTMLAnchorElement>('[aria-label="Editar questão 401"]').getAttribute("href"),"/questoes/401/editar");assert.match(progressText(),/Questão 1 de 2/);
  await clickElement(el('[aria-label="Excluir questão 401"]'));assert.ok(h.requests.some(r=>r.url==="/api/questions/401?impact=1"));
  const dialog=el("[data-question-deletion]");assert.match(dialog.textContent??"",/Excluir questão #401\?/);assert.match(dialog.textContent??"",/A exclusão é permanente/);
  await clickText("Cancelar");assert.equal(d.querySelector("[role=alertdialog]"),null);assert.deepEqual(deletions(h),[]);assert.ok(el('[aria-label="Excluir questão 401"]'));
  await clickElement(el('[aria-label="Excluir questão 401"]'));await clickText("Excluir permanentemente");
  assert.deepEqual(deletions(h),["/api/questions/401"]);assert.equal(d.querySelector("[role=alertdialog]"),null);assert.match(h.notices.join(),/Questão excluída/);
  assert.ok(el('[aria-label="Excluir questão 402"]'),"a fila avançou para a próxima questão");assert.match(progressText(),/Questão 1 de 1/);
});
test("Resolver: excluir a questão já respondida desfaz o placar e encerra quando não há mais questões",async()=>{
  const h=await mountSolver({query:"quantity=2"});await clickText("Iniciar questões");await answerOption("B");await clickText("Confirmar resposta");
  assert.match(progressText(),/1 acertos · 0 erros/);
  await clickElement(el('[aria-label="Excluir questão 401"]'));await clickText("Excluir permanentemente");assert.deepEqual(deletions(h),["/api/questions/401"]);
  assert.match(progressText(),/0 acertos · 0 erros/);assert.match(progressText(),/de 1/);assert.ok(el('[aria-label="Excluir questão 402"]'));
  await clickElement(el('[aria-label="Excluir questão 402"]'));await clickText("Excluir permanentemente");assert.match(text(),/Sessão concluída/);
});
test("Resolver: falha ao excluir mantém a questão, o diálogo e o placar",async()=>{
  const h=await mountSolver({query:"quantity=2",deleteError:true});await clickText("Iniciar questões");await clickElement(el('[aria-label="Excluir questão 401"]'));await clickText("Excluir permanentemente");
  assert.match(h.notices.join(),/Falha local ao excluir questão/);assert.equal(h.notices.some(n=>/Questão excluída/.test(n)),false);assert.ok(d.querySelector("[role=alertdialog]"));
  await clickText("Cancelar");assert.ok(el('[aria-label="Excluir questão 401"]'));assert.match(progressText(),/Questão 1 de 2/);
});
test("Resolver: na lista contínua, excluir remove só o cartão e ajusta o total",async()=>{
  const h=await mountSolver({query:"quantity=2"});await selectValue("Visualização","Lista contínua");await clickText("Iniciar questões");
  assert.equal(d.querySelectorAll(".solver-question").length,2);assert.match(progressText(),/0 de 2 respondidas/);
  await clickElement(el('[aria-label="Excluir questão 402"]'));await clickText("Excluir permanentemente");assert.deepEqual(deletions(h),["/api/questions/402"]);
  assert.equal(d.querySelectorAll(".solver-question").length,1);assert.ok(el('[aria-label="Excluir questão 401"]'));assert.match(progressText(),/0 de 1 respondidas/);
});
