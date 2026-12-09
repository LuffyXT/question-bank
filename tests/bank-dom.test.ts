import assert from 'node:assert/strict';
import test,{after,afterEach} from 'node:test';
import {act} from 'react';
import {bankQuestion,longBankQuestion} from './fixtures/bank.ts';
import {rolesCatalog} from './fixtures/solver.ts';
import {literalBase,literalStatement,literalComment} from './fixtures/solver.ts';
import {bankEnv,bankDocument as d,el,mountBank,closeBank,button,click,key,select,input,submit,check,rowSelect} from './helpers/bank-dom.ts';
afterEach(closeBank);after(()=>bankEnv.cleanup());
const text=()=>d.querySelector('#test-root')!.textContent??'';
const params=(url:string)=>new URL(url,'https://fixture.test').searchParams;
const mutations=(h:Awaited<ReturnType<typeof mountBank>>)=>h.requests.filter(r=>r.init?.method);

test('Banco: pesquisa usa página de 25 e total do servidor, sem aplicar elegibilidade do Resolver',async()=>{
 const h=await mountBank({total:784});assert.deepEqual(Object.fromEntries(params(h.lists()[0].url)),{page:'1',pageSize:'25'});assert.equal(d.querySelectorAll('tbody tr').length,25);assert.match(text(),/784 questão\(ões\) encontrada/);for(const status of ['Ativa','Anulada','Desatualizada','Sem gabarito','Em revisão'])assert.ok(text().includes(status));assert.ok(d.querySelector('a[href="/questions/new"]'));assert.ok(d.querySelector('a[href="/questions/401/edit"]'));
});
test('Banco: texto digitado difere de texto enviado, formulário mantém trim e recarga explícita',async()=>{
 const h=await mountBank();await input('  texto ainda digitado  ');assert.equal(h.lists().length,1);assert.match(el('.bank-search-draft').textContent??'',/ainda não enviado/);assert.equal(d.querySelector('.bank-applied-filters'),null);await submit();assert.equal(params(h.lists().at(-1)!.url).get('q'),'texto ainda digitado');assert.match(el('.bank-applied-filters').textContent??'',/Texto enviado: texto ainda digitado/);assert.equal(d.querySelector('.bank-search-draft'),null);await input('Outro rascunho');assert.match(el('.bank-applied-filters').textContent??'',/texto ainda digitado/);await input('texto ainda digitado');const n=h.lists().length;await submit();assert.equal(h.lists().length,n+1);
});
test('Banco: filtros hierárquicos multisselecionados limpam somente filhos incompatíveis',async()=>{
 const h=await mountBank();for(const name of ['Língua Portuguesa','Direito Constitucional','Concordância verbal','Regência','Direitos fundamentais','Sujeito composto','Verbos transitivos','Garantias individuais'])await check(name);
 let p=params(h.lists().at(-1)!.url);assert.equal(p.get('disciplineIds'),'1,2');assert.equal(p.get('topicIds'),'11,12,21');assert.equal(p.get('subtopicIds'),'111,121,211');await check('Língua Portuguesa');p=params(h.lists().at(-1)!.url);assert.equal(p.get('topicIds'),'21');assert.equal(p.get('subtopicIds'),'211');await check('Direitos fundamentais');assert.equal(params(h.lists().at(-1)!.url).has('subtopicIds'),false);
});
test('Banco: banca, órgão, concurso e anos do catálogo permanecem independentes',async()=>{
 const h=await mountBank();for(const name of ['Banca de referência','Banca municipal','Prefeitura Municipal','Concurso de referência','2026','2023'])await check(name);await check('Prefeitura Municipal');const p=params(h.lists().at(-1)!.url);assert.equal(p.get('boardIds'),'3,4');assert.equal(p.has('organizationIds'),false);assert.equal(p.get('contestIds'),'7');assert.equal(p.get('years'),'2026,2023');assert.equal(d.querySelector('input[value="2025"]'),null);
});
for(const status of ['Ativa','Anulada','Desatualizada','Sem gabarito','Em revisão'])test(`Banco: filtro administrativo ${status} mantém parâmetro e acesso ao registro`,async()=>{
 const h=await mountBank();await select('Filtrar por status',status);assert.equal(params(h.lists().at(-1)!.url).get('status'),status);assert.match(text(),new RegExp(`Status: ${status}`));assert.equal(d.querySelectorAll('tbody tr').length,25);
});
test('Banco: comentário com/sem, reset e filtros recolhidos mantêm critérios identificáveis',async()=>{
 const h=await mountBank();await select('Filtrar por comentário','Com comentário');assert.equal(params(h.lists().at(-1)!.url).get('comment'),'with');await select('Filtrar por comentário','Sem comentário');assert.equal(params(h.lists().at(-1)!.url).get('comment'),'without');await check('Banca de referência');el<HTMLDetailsElement>('.bank-filters').open=false;assert.match(el('.bank-applied-filters').textContent??'',/Bancas: 1/);await button('Limpar filtros');assert.deepEqual(Object.fromEntries(params(h.lists().at(-1)!.url)),{page:'1',pageSize:'25'});
});
test('Banco: paginação mantém 25 registros e filtros reiniciam página sem apagar seleção',async()=>{
 const h=await mountBank();await rowSelect(401);await button('Próxima');assert.equal(params(h.lists().at(-1)!.url).get('page'),'2');assert.equal(d.querySelectorAll('tbody tr').length,25);await rowSelect(426);assert.match(text(),/2 selecionada\(s\) entre páginas/);await select('Filtrar por status','Em revisão');assert.equal(params(h.lists().at(-1)!.url).get('page'),'1');assert.equal(el('[aria-label="Selecionar questão 401"]').getAttribute('aria-checked'),'true');assert.match(text(),/2 selecionada/);await button('Limpar seleção');assert.equal(d.querySelector('.bank-bulk'),null);
});
test('Banco: selecionar e desmarcar página atual preserva IDs de outras páginas',async()=>{
 await mountBank();await click(el('[aria-label="Selecionar página"]'));assert.match(text(),/25 selecionada/);await button('Próxima');await rowSelect(426);assert.match(text(),/26 selecionada/);await button('Anterior');await click(el('[aria-label="Selecionar página"]'));assert.match(text(),/1 selecionada/);await button('Próxima');assert.equal(el('[aria-label="Selecionar questão 426"]').getAttribute('aria-checked'),'true');
});
for(const [name,action,value] of [['Marcar para revisão','mark-review',undefined],['Desmarcar revisão','unmark-review',undefined],['Status: Desatualizada','status','Desatualizada'],['Disciplina: Língua Portuguesa','discipline','1'],['Assunto: Concordância verbal','topic','11'],['Subassunto: Sujeito composto','subtopic','111']] as const)test(`Banco: operação ${name} mantém payload e seleção entre páginas`,async()=>{
 const h=await mountBank();await rowSelect(401);await button('Próxima');await rowSelect(426);await select('Ação em lote',name);await button('Aplicar somente às selecionadas');assert.deepEqual(mutations(h).map(r=>({url:r.url,method:r.init?.method,body:r.body})),[{url:'/api/questions/bulk',method:'PATCH',body:{ids:[401,426],action,...value?{value}:{}}}]);assert.equal(d.querySelector('.bank-bulk'),null);assert.match(h.notices.join(),/2 questão\(ões\) atualizada/);
});
test('Banco: lote parcial conserva somente falhas e exibe IDs e motivos',async()=>{
 const h=await mountBank({bulkFailures:[{id:402,reason:'Possui histórico: preservada'}]});await rowSelect(401);await rowSelect(402);await select('Ação em lote','Marcar para revisão');await button('Aplicar somente às selecionadas');assert.match(el('.bank-bulk-failures').textContent??'',/#402: Possui histórico: preservada/);assert.equal(el('[aria-label="Selecionar questão 402"]').getAttribute('aria-checked'),'true');assert.equal(el('[aria-label="Selecionar questão 401"]').getAttribute('aria-checked'),'false');assert.match(text(),/1 selecionada/);assert.match(h.notices.join(),/1 bloqueada/);
});
test('Banco: exclusão em lote mantém confirmação e proteção de histórico sem permanent',async()=>{
 const h=await mountBank({bulkFailures:[{id:402,reason:'Histórico protegido'}]});await rowSelect(401);await rowSelect(402);await button('Excluir selecionadas');assert.match(h.confirmations[0],/2 questões selecionadas.*histórico serão preservadas/);assert.deepEqual(mutations(h)[0].body,{ids:[401,402],action:'delete'});assert.equal(h.requests.some(r=>r.url.includes('permanent=1')),false);assert.equal(h.requests.some(r=>r.init?.method==='DELETE'),false);assert.match(el('.bank-bulk-failures').textContent??'',/#402: Histórico protegido/);assert.ok(h.records().some(q=>q.id===402));
});
test('Banco: cancelamento de exclusão em lote não muta nem limpa seleção',async()=>{
 const h=await mountBank({confirm:false});await rowSelect(401);await button('Excluir selecionadas');assert.equal(mutations(h).length,0);assert.match(text(),/1 selecionada/);
});
test('Banco: lote pendente bloqueia novo envio e falha total mantém motivos',async()=>{
 const h=await mountBank({holdBulk:true,bulkError:true});await rowSelect(401);await select('Ação em lote','Marcar para revisão');await button('Aplicar somente às selecionadas');assert.match(el('.bank-bulk [role=status]').textContent??'',/Processando/);await button('Aplicar somente às selecionadas');assert.equal(mutations(h).length,1);await h.release('bulk');assert.match(el('.bank-bulk-failures').textContent??'',/#401: Lote local indisponível/);assert.match(text(),/1 selecionada/);
});
test('Banco: exclusão individual consulta impacto, mostra dependências e exige segunda confirmação',async()=>{
 const h=await mountBank({dependencies:true,holdImpact:true});await click(el('[aria-label="Excluir questão 401"]'));assert.equal(h.requests.at(-1)!.url,'/api/questions/401?impact=1');assert.match(el('[role=alertdialog]').textContent??'',/Consultando relacionamentos/);assert.equal(el<HTMLButtonElement>('[data-bank-deletion] button:last-child').disabled,true);await h.release('impact');assert.match(el('[role=alertdialog]').textContent??'',/7 tentativas/);assert.match(el('[role=alertdialog]').textContent??'',/Histórico e das estatísticas/);await button('Continuar');assert.match(el('[role=alertdialog]').textContent??'',/Confirmar exclusão permanente/);assert.equal(mutations(h).length,0);await button('Excluir permanentemente');assert.equal(mutations(h)[0].url,'/api/questions/401?permanent=1');assert.equal(mutations(h)[0].init?.method,'DELETE');assert.equal(d.querySelector('[role=alertdialog]'),null);assert.equal(d.querySelector('[aria-label="Selecionar questão 401"]'),null);assert.match(h.notices.join(),/Questão excluída/);
});
test('Banco: exclusão sem histórico não vira permanente e cancela sem mutação',async()=>{
 const h=await mountBank();await click(el('[aria-label="Excluir questão 401"]'));assert.match(el('[role=alertdialog]').textContent??'',/Nenhum relacionamento histórico/);await button('Cancelar');assert.equal(mutations(h).length,0);await click(el('[aria-label="Excluir questão 401"]'));await button('Excluir permanentemente');assert.equal(mutations(h)[0].url,'/api/questions/401');
});
test('Banco: exclusão pendente não anuncia sucesso e erro conserva diálogo para retry',async()=>{
 const opts={holdDelete:true,deleteError:true};const h=await mountBank(opts);await click(el('[aria-label="Excluir questão 401"]'));await button('Excluir permanentemente');assert.equal(el<HTMLButtonElement>('[data-bank-deletion] button:last-child').disabled,true);await button('Excluir permanentemente');assert.equal(mutations(h).length,1);assert.equal(h.notices.length,0);await h.release('delete');assert.match(h.notices.join(),/Falha local ao excluir/);assert.ok(d.querySelector('[role=alertdialog]'));await button('Cancelar');assert.equal(d.querySelector('[data-slot=alert-dialog-overlay]'),null);
});
test('Banco: redução de total após exclusão retorna à página anterior válida',async()=>{
 const h=await mountBank({count:26});await button('Próxima');await click(el('[aria-label="Excluir questão 426"]'));await button('Excluir permanentemente');assert.equal(params(h.lists().at(-1)!.url).get('page'),'1');assert.equal(d.querySelectorAll('tbody tr').length,25);
});
test('Banco: Sheet mostra conteúdo administrativo integral, imagens, origem e revisão de comentário',async()=>{
 const h=await mountBank();await click(el('[aria-label="Visualizar questão 401"]'));const sheet=el('[data-bank-detail]');assert.equal(el('.bank-detail-base .bank-detail-prose').textContent,literalBase);assert.equal(el('.bank-detail-statement').textContent,literalStatement);assert.equal(sheet.querySelectorAll('.bank-detail-option').length,3);assert.match(sheet.textContent??'',/Gabarito: B/);assert.match(sheet.textContent??'',/Origem: Oficial/);assert.match(sheet.textContent??'',/Revisão: Revisado/);assert.ok(sheet.textContent?.includes(literalComment));assert.deepEqual([...sheet.querySelectorAll('img')].map(i=>i.getAttribute('src')),['/api/media/902','/api/media/901']);assert.deepEqual([...sheet.querySelectorAll('a[target=_blank]')].map(i=>i.getAttribute('href')),['/api/media/902','/api/media/901']);assert.equal(sheet.querySelector('script'),null);assert.ok(sheet.querySelector('a[href="/questions/401/edit"]'));assert.equal(mutations(h).length,0);await key(sheet,'Escape');assert.equal(d.querySelector('[data-bank-detail]'),null);assert.equal(d.querySelector('[data-slot=sheet-overlay]'),null);
});
test('Banco: marcação manual só muda após resposta confirmada e mantém POST original',async()=>{
 const h=await mountBank();await click(el('[aria-label="Visualizar questão 401"]'));await button('Marcar para revisão');assert.deepEqual(mutations(h)[0].body,{questionId:401,marked:true});assert.equal(mutations(h)[0].url,'/api/review');await button('Marcada para revisão');assert.deepEqual(mutations(h)[1].body,{questionId:401,marked:false});
});
test('Banco: detalhes longos, alternativas variáveis, zero e contagem indisponível são distintos',async()=>{
 await mountBank({questions:[{...longBankQuestion,attemptCount:undefined}]});assert.equal(el('td[data-label=Tentativas]').textContent,'—');await click(el('[aria-label="Visualizar questão 401"]'));assert.equal(el('.bank-detail-base .bank-detail-prose').textContent,longBankQuestion.baseTextContent);assert.equal(d.querySelectorAll('.bank-detail-option').length,8);assert.equal(el('.bank-detail-option:nth-child(2) .bank-detail-prose').textContent,longBankQuestion.options![1].content);assert.ok(el('[data-bank-detail]').textContent?.includes(longBankQuestion.comment!));
});
test('Banco: duplicação mantém texto-base, payload e cópia de imagens',async()=>{
 const h=await mountBank({questions:[bankQuestion]});await click(el('[aria-label="Duplicar questão 401"]'));const posts=mutations(h);assert.equal(posts[0].url,'/api/questions');assert.deepEqual(posts[0].body,{...bankQuestion,sourceName:'Fonte local · cópia'});assert.equal(posts[1].url,'/api/media');const form=posts[1].init?.body as FormData;assert.equal(form.get('owner'),'question');assert.equal(form.get('id'),'900');assert.equal(form.get('altText'),bankQuestion.images![0].altText);assert.equal((form.get('file') as File).name,bankQuestion.images![0].originalName);assert.match(h.notices.join(),/Cópia criada para edição/);
});
test('Banco: falha parcial de mídia mantém mensagem real e recarrega sem sucesso falso',async()=>{
 const h=await mountBank({questions:[bankQuestion],mediaError:true});await click(el('[aria-label="Duplicar questão 401"]'));assert.match(h.notices.join(),/duplicada, mas nem todas as imagens/);assert.equal(h.notices.some(s=>s.includes('Cópia criada')),false);assert.equal(h.lists().length,2);assert.ok(h.records().some(q=>q.id===900));
});
test('Banco: erro ao duplicar ou inspecionar impacto não executa exclusão',async()=>{
 const h=await mountBank({duplicateError:true,impactError:true});await click(el('[aria-label="Duplicar questão 401"]'));assert.match(h.notices.join(),/Falha local de duplicação/);await click(el('[aria-label="Excluir questão 401"]'));assert.equal(d.querySelector('[role=alertdialog]'),null);assert.equal(h.requests.some(r=>r.init?.method==='DELETE'),false);assert.match(h.notices.join(),/Impacto local indisponível/);
});
test('Banco: vazio, sem resultados e erro de requisição não são confundidos',async()=>{
 await mountBank({count:0});assert.match(text(),/0 questão\(ões\)/);assert.match(text(),/Nenhuma questão encontrada/);await input('termo inexistente');await submit();assert.match(text(),/Texto enviado: termo inexistente/);assert.match(text(),/Nenhuma questão encontrada/);
 await mountBank({listError:true});assert.match(el('[role=alert]').textContent??'',/Falha local de questões/);assert.match(el('.bank-list-heading').textContent??'',/Contagem indisponível/);assert.equal(d.querySelector('.bank-empty'),null);
});
test('Banco: carregamento de catálogo e erro de metadados conservam mensagens reais',async()=>{
 const h=await mountBank({holdMeta:true});assert.match(text(),/Catálogo ainda não disponível/);await h.release('meta');assert.equal(d.querySelector('.bank-filters [role=status]'),null);await mountBank({metaError:true});assert.match(el('[role=alert]').textContent??'',/Falha local de metadados/);
});
test('Banco: resposta antiga abortada não substitui pesquisa recente nem seu erro',async()=>{
 const h=await mountBank({holdList:true});assert.match(text(),/Carregando questões/);await h.releaseList(0);await select('Filtrar por status','Ativa');await select('Filtrar por status','Anulada');assert.equal(h.lists()[1].init?.signal?.aborted,true);await h.releaseList(2,{questions:[{...bankQuestion,id:999,statement:'Resultado recente'}],total:88});await h.releaseList(1,{questions:[{...bankQuestion,statement:'Resultado antigo'}],total:1});assert.match(text(),/Resultado recente/);assert.equal(text().includes('Resultado antigo'),false);assert.match(text(),/88 questão\(ões\)/);
});
test('Banco: AppShell, tema e larguras simuladas não remontam seleção nem refazem consulta',async()=>{
 const h=await mountBank({shell:true});await rowSelect(401);const bank=el('[data-question-bank]');await click(el('[data-slot=sidebar-trigger]'));await click(el('[aria-label="Usar tema escuro"]'));await act(async()=>{for(const w of [1440,1024,768,390,320,1440])bankEnv.resize(w);});assert.ok(el('[data-question-bank]')===bank);assert.equal(el('[aria-label="Selecionar questão 401"]').getAttribute('aria-checked'),'true');assert.equal(h.lists().length,1);assert.equal(mutations(h).length,0);
});

test('Banco: falha de detalhe ou marcação não produz estado de sucesso',async()=>{
 const h=await mountBank({detailError:true});await click(el('[aria-label="Visualizar questão 401"]'));assert.equal(d.querySelector('[data-bank-detail]'),null);assert.match(h.notices.join(),/Detalhe local indisponível/);
 const fail=await mountBank({reviewError:true});await click(el('[aria-label="Visualizar questão 401"]'));await button('Marcar para revisão');assert.ok([...d.querySelectorAll('button')].some(b=>b.textContent?.trim()==='Marcar para revisão'));assert.equal(fail.notices.some(n=>n.includes('Questão marcada')),false);assert.match(fail.notices.join(),/Falha local de revisão/);
});
test('Banco: erro de resposta obsoleta é descartado e unmount aborta pesquisa pendente',async()=>{
 const h=await mountBank({holdList:true});await h.releaseList(0);await select('Filtrar por status','Ativa');await select('Filtrar por status','Anulada');await h.releaseList(2,{questions:[bankQuestion],total:1});await h.releaseList(1,undefined,'Erro obsoleto');assert.equal(d.querySelector('[role=alert]'),null);await select('Filtrar por status','Em revisão');const signal=h.lists().at(-1)!.init?.signal;await closeBank();assert.equal(signal?.aborted,true);
});
test('Banco: checkboxes reais ficam quadrados e rótulos preservam alvo ampliado',async()=>{
 await mountBank();await check('Língua Portuguesa');const {readFileSync}=await import('node:fs'),{postcss}=await import('./helpers/design-theme.ts');const parsed=await postcss([]).process(readFileSync('components/bank/question-bank.css','utf8'),{from:'components/bank/question-bank.css'});
 function walk(n:{type:string;selector?:string;nodes?:typeof parsed.root.nodes;toString():string}):void{
  if(n.type==='rule'&&n.selector&&n.nodes?.some(child=>child.type==='decl'&&/^(height|min-height):/.test(child.toString())))for(const checkbox of d.querySelectorAll('[role=checkbox]'))assert.equal(checkbox.matches(n.selector),false,`${n.selector} não deve impor altura de ação ao checkbox`);
  for(const child of n.nodes??[])walk(child);
 }
 walk(parsed.root);for(const c of d.querySelectorAll('[role=checkbox]'))assert.ok(c.classList.contains('size-4'));assert.ok(el('[aria-label="Selecionar questão 401"]').closest('.bank-checkbox-target'));assert.equal(el('tbody tr td[data-label=Tentativas]').textContent,'0');
});
test('Banco: Sheet oferece Excluir questão, fecha o detalhe e usa o mesmo diálogo de impacto',async()=>{
 const h=await mountBank({dependencies:true});await click(el('[aria-label="Visualizar questão 401"]'));await button('Excluir questão');
 assert.equal(d.querySelector('[data-bank-detail]'),null);assert.equal(h.requests.at(-1)!.url,'/api/questions/401?impact=1');const dialog=el('[data-question-deletion]');assert.match(dialog.textContent??'',/Excluir questão #401\?/);assert.match(dialog.textContent??'',/A exclusão é permanente/);assert.match(dialog.textContent??'',/7 tentativas/);
 await button('Cancelar');assert.equal(mutations(h).length,0);assert.ok(d.querySelector('[aria-label="Selecionar questão 401"]'));
 await click(el('[aria-label="Visualizar questão 401"]'));await button('Excluir questão');await button('Continuar');await button('Excluir permanentemente');
 assert.deepEqual(mutations(h).map(r=>[r.init?.method,r.url]),[['DELETE','/api/questions/401?permanent=1']]);assert.equal(d.querySelector('[role=alertdialog]'),null);assert.equal(d.querySelector('[aria-label="Selecionar questão 401"]'),null);assert.match(h.notices.join(),/Questão excluída/);
});
test('Banco: anular em lote pede confirmação explicando o recálculo; cancelar não envia nada',async()=>{
 const cancelled=await mountBank({confirm:false});await rowSelect(401);await select('Ação em lote','Status: Anulada');await button('Aplicar somente às selecionadas');
 assert.match(cancelled.confirmations.at(-1)!,/Anular 1 questão\(ões\).*sem gabarito.*Nenhuma tentativa será apagada/);assert.equal(mutations(cancelled).length,0);
 const h=await mountBank();await rowSelect(401);await rowSelect(402);await select('Ação em lote','Status: Anulada');await button('Aplicar somente às selecionadas');
 assert.deepEqual(mutations(h).map(r=>({url:r.url,method:r.init?.method,body:r.body})),[{url:'/api/questions/bulk',method:'PATCH',body:{ids:[401,402],action:'status',value:'Anulada'}}]);
});

test('Banco: busca por texto-base ou #ID vai ao servidor, Esc limpa e filtros de catálogo ignoram acentos',async()=>{
 const h=await mountBank();assert.match(el<HTMLInputElement>('[aria-label="Pesquisar questões"]').placeholder,/texto-base.*#ID/);
 await input('#12 demonstracao');await submit();assert.equal(params(h.lists().at(-1)!.url).get('q'),'#12 demonstracao');
 await key(el('[aria-label="Pesquisar questões"]'),'Escape');assert.equal(el<HTMLInputElement>('[aria-label="Pesquisar questões"]').value,'');assert.equal(params(h.lists().at(-1)!.url).has('q'),false);
 const filter=el('[data-catalog-filter="Disciplinas"]');(filter as HTMLDetailsElement).open=true;const search=el<HTMLInputElement>('[data-catalog-filter="Disciplinas"] input[type="search"]');
 await act(async()=>{Object.getOwnPropertyDescriptor(bankEnv.window.HTMLInputElement.prototype,'value')!.set!.call(search,'LINGUA portugues');search.dispatchEvent(new bankEnv.window.Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,15));});
 assert.deepEqual([...filter.querySelectorAll('label')].map(n=>n.textContent?.trim()),['Língua Portuguesa']);
 await check('Língua Portuguesa');assert.match(params(h.lists().at(-1)!.url).getAll('disciplineIds').join(','),/\b1\b/);
});

const typeIn=async(selector:string,value:string)=>{const node=el<HTMLInputElement>(selector);await act(async()=>{Object.getOwnPropertyDescriptor(bankEnv.window.HTMLInputElement.prototype,'value')!.set!.call(node,value);node.dispatchEvent(new bankEnv.window.Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,15));});};
const filterLabels=(label:string)=>[...el(`[data-catalog-filter="${label}"]`).querySelectorAll('label')].map(n=>n.textContent?.trim());

test('Banco: filtros de Cargos e Dificuldades buscam sem acento, filtram, voltam à página 1, limpam e descartam cadastros removidos',async()=>{
 const catalog=structuredClone(rolesCatalog);const h=await mountBank({catalog});
 assert.deepEqual(filterLabels('Cargos'),['Técnico administrativo','Analista Judiciário']);
 await typeIn('[data-catalog-filter="Cargos"] input[type="search"]','ANALISTA judiciario');assert.deepEqual(filterLabels('Cargos'),['Analista Judiciário']);
 await check('Analista Judiciário');let p=params(h.lists().at(-1)!.url);assert.equal(p.get('roleIds'),'14');assert.equal(p.get('page'),'1');
 await typeIn('[data-catalog-filter="Dificuldades"] input[type="search"]','dificil');assert.deepEqual(filterLabels('Dificuldades'),['Difícil']);
 await typeIn('[data-catalog-filter="Dificuldades"] input[type="search"]','inexistente');assert.match(el('[data-catalog-filter="Dificuldades"]').textContent!,/Nenhum resultado para “inexistente”/);
 await typeIn('[data-catalog-filter="Dificuldades"] input[type="search"]','DIFÍCIL');await check('Difícil');
 p=params(h.lists().at(-1)!.url);assert.equal(p.get('roleIds'),'14');assert.equal(p.get('difficultyIds'),'13');
 assert.match(el('.bank-applied-filters').textContent!,/Cargos: 1.*Dificuldades: 1/);
 await typeIn('[data-catalog-filter="Cargos"] input[type="search"]','tecnico');assert.deepEqual(filterLabels('Cargos'),['Analista Judiciário','Técnico administrativo'],'o cargo marcado continua visível fora da busca');
 catalog.roles=catalog.roles.filter(r=>r.id!==14);
 await act(async()=>{bankEnv.window.dispatchEvent(new bankEnv.window.Event('bank-meta-changed'));await new Promise(r=>setTimeout(r,30));});
 p=params(h.lists().at(-1)!.url);assert.equal(p.has('roleIds'),false,'cargo removido do catálogo sai do filtro');assert.equal(p.get('difficultyIds'),'13');
 await button('Limpar filtros');p=params(h.lists().at(-1)!.url);assert.equal(p.has('difficultyIds'),false);assert.equal(p.has('roleIds'),false);
});
