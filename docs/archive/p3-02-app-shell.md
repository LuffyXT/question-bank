# Fase 2 · Etapa 2 — AppShell e navegação P3

Estado: checkpoint local para revisão. **Não hospedado, não publicado; Etapa 3 não iniciada.**

## Base e recuperação

- Base confirmada: `fa917830b7f7cd9725f529ff2604a2fc41c1b53c`, tag `checkpoint/p3-foundation-step1-20261015`, branch anterior `uiux/p3-foundation-step1`.
- Árvore limpa no início, sem commits posteriores. Todas as mudanças da fundação foram preservadas.
- Referência anterior à Etapa 2: `checkpoint/p3-before-step2-20261015`, no mesmo commit da Etapa 1. O bundle da Etapa 1 foi verificado antes das alterações.
- Branch desta implementação: `uiux/p3-shell-step2`. Tag final: `checkpoint/p3-shell-step2-20261015`. Commit e bundle completo verificado informados no handoff.
- A hospedagem foi consultada somente para metadados: última versão 38, Site ativo, mesma URL de produção. Nenhum save-version ou deploy foi chamado.

## Implementação

| Before | After | Why |
|---|---|---|
| Sidebar de 256px / recolhida de 48px | 216px / 68px, definidos nos tokens | Referência híbrida aprovada; mais área útil sem apertar o modo de ícones |
| Marca com livro e nome em linha | Monograma editorial `bq` e wordmark em duas linhas | Identidade discreta, sem ícone decorativo adicional |
| Links de altura fixa, truncate e transição de largura/padding | Mínimo 36px, texto de 13px, wrap e mudanças instantâneas | Rótulos completos, densidade e navegação por teclado sem espera |
| Grupos com opacidade, margem negativa e animação no recolhimento | Rótulos de 12px com cor semântica; ocultação direta no modo recolhido | Contraste e ritmo previsíveis |
| Rolagem desativada no modo de ícones | Rolagem vertical também recolhida | Todos os destinos continuam alcançáveis em janela baixa |
| Faixa lateral invisível `SidebarRail` | Um único controle visível na topbar | Remover alvo redundante que poderia interceptar cliques junto à borda |
| Topbar de 64px com frase genérica repetida | Mínimo 52px, seção atual e contexto quando há subpágina | Contexto real da rota, sem competir com o título da página |
| Ctrl/Cmd+B global com `preventDefault()` | Nenhum atalho/listener global próprio | Não interferir em edição, atalhos do browser ou operações normais |
| Menu mobile com Fechar oculto e descrições em inglês | Fechar visível de 44px, nome/descrição em português | Ação acessível e previsível |
| Sheet sem Trigger Radix correspondente fora da sidebar | Ref explícita para devolver o foco ao botão que abriu | Manter a estrutura existente sem envolver/remontar páginas |
| Portais de tooltip preparados mesmo quando ocultos | Tooltip só no desktop recolhido; nomes acessíveis e `title` em todos os links | Evitar camadas invisíveis e trabalho de posicionamento sem utilidade |
| Drawer poderia guardar `openMobile=true` ao passar para desktop | Reset local ao sair do breakpoint mobile | Não reabrir overlay inadvertidamente ao voltar ao mobile |

A comparação acima descreve código e comportamento de testes. Não é uma comparação de screenshots.

### Organização e contexto

`components/app-navigation.ts` concentra o inventário de apresentação e a correspondência de rota. Não é um roteador: não muda URL, não despacha eventos, não carrega páginas e não consulta backend.

Os três grupos e os **12 destinos existentes** foram preservados, na mesma ordem:

| Grupo | Destinos |
|---|---|
| Estudar | `/`, `/resolver`, `/simulados`, `/caderno`, `/revisao` |
| Acervo | `/banco`, `/importar`, `/nova`, `/classificar` |
| Acompanhar | `/historico`, `/estatisticas`, `/configuracoes` |

As subpáginas existentes continuam acessíveis pelos fluxos atuais, sem novos itens inventados:

- `/questoes/[id]/editar`: Banco de questões ativo; topbar “Acervo · Editar questão”.
- `/simulados/[id]`: Simulados ativo; topbar “Estudar · Simulados”. Não se afirma que esteja em andamento, pois a URL não fornece esse estado.
- `/simulados/historico`: Simulados ativo; topbar “Estudar · Histórico de simulados”.

Os links são `<a href>` nativos, sem handlers de clique, Next Link ou router próprio. A correspondência ativa agora respeita limites de segmento; `/simulados-extra` não seleciona `/simulados`. Isso altera somente a indicação visual, não roteamento ou acesso.

### Tokens e composição

Nenhuma cor foi adicionada nem alterada. A P3 e os estados semânticos da Etapa 1 permanecem como fonte de verdade em `app/globals.css`.

Tokens geométricos novos:

| Token | Valor |
|---|---|
| `navigation-width` | `13.5rem` (216px com root de 16px) |
| `navigation-width-collapsed` | `4.25rem` (68px) |
| `navigation-mobile-width` | `min(20rem, calc(100vw - 1rem))` |
| `navigation-text-size` | `.8125rem` (13px) |
| `navigation-item-height` | `2.25rem` (mínimo 36px) |
| `shell-header-height` | `3.25rem` (mínimo 52px, acrescido da safe area) |

Mobile e ponteiro coarse usam o token de toque existente, 44px. Os grupos usam 12px. Títulos/rótulos longos têm `min-width: 0` e wrap, sem altura fixa do item. Sidebar e marca usam os mesmos papéis P3 de superfície, texto, seleção, borda e foco.

O breakpoint existente de 768px foi preservado: 768/1024/1440 usam sidebar desktop; 320/390 usam Drawer. Não há detecção por user-agent. A largura mobile preserva uma faixa externa e não excede o viewport.

Os estilos novos usam classes `shell-*` restritas à navegação, inclusive quando o portal mobile é montado fora da árvore DOM do AppShell. A largura máxima de 1280px, os paddings e a composição interna das páginas não mudaram.

## Compatibilidade, foco e estado

- As páginas continuam no mesmo ramo de `SidebarInset`, sem chaves dependentes de rota/sidebar e sem branches condicionais em torno de `children`.
- Os estados desktop e mobile permanecem locais ao Provider de navegação. Não foram introduzidos loaders, fetches, contextos de estudo ou sincronizações com dados de negócio.
- Radix Sheet/Dialog continua responsável por foco modal, Escape, clique externo, portal, scroll lock e limpeza. Não foi criado overlay ou focus trap próprio.
- Na abertura mobile, o foco vai para o link ativo, ou para o primeiro destino caso não haja ativo. No fechamento, o foco retorna ao trigger existente. O `preventDefault` desses callbacks é **local ao autofocus Radix**, para substituir o destino de foco padrão; não há captura global de teclado ou clique.
- O trigger informa `aria-controls`, `aria-expanded`, `aria-haspopup` mobile, label e título específicos para abrir/recolher/expandir. O Drawer tem título/descrição associados.
- Fechar permanece visível. Nav com rolagem interna e `overscroll-contain`; safe areas no cabeçalho, botão Fechar e rodapé. `viewportFit: cover` foi adicionado sem restringir zoom.
- No recolhido, cada destino conserva `aria-label`, título nativo e tooltip por foco/hover. O foco sólido compartilhado da Etapa 1 permanece nos links e controles.
- O cookie de navegação preexistente continua sendo escrito como antes; não se criou nova preferência nem leitura do cookie para alterar o estado inicial de cada documento. Agora falhas de cookie são toleradas para não interromper o controle local. Navegação nativa entre documentos mantém seu comportamento anterior.
- A lógica do ThemeToggle não mudou; só suas classes e ocultação do rótulo no recolhido. O provider de tema e sua persistência não foram alterados.
- Ajustes de leitura, chave `banco-questoes:reading:v1`, conteúdo literal, tipografia do estudo e correções v35/v38 permanecem intactos. O editor de textos-base, importação, histórico, filtros, respostas e simulados não foram editados.

Mudanças comportamentais deliberadas e restritas à navegação: remoção do Ctrl/Cmd+B global e da rail invisível; precisão da indicação de rota ativa; autofocus/retorno de foco mobile; descarte do estado aberto ao voltar para desktop; tooltip somente onde seu rótulo está oculto. Nenhuma regra de negócio foi modificada.

## Arquivos

| Papel | Arquivos |
|---|---|
| Composição/inventário | `components/app-shell.tsx`, `components/app-navigation.ts` |
| Primitives estritamente necessárias | `components/ui/sidebar.tsx`, `components/theme-toggle.tsx` |
| Tokens/CSS/viewport | `app/globals.css`, `app/layout.tsx` |
| Testes novos | `tests/app-navigation.test.ts`, `tests/app-shell-dom.test.ts`, `tests/helpers/shell-dom.ts` |
| Helper compatível | `tests/helpers/ui-module.ts` — loader anterior mantido; factory opcional para isolar APIs de host |
| Dependências de teste | `package.json`, `pnpm-lock.yaml` — apenas `jsdom@26.1.0` e `@types/jsdom@21.1.7` em devDependencies |
| Relatório | este arquivo |

JSDOM é uma dependência de desenvolvimento para exercitar React/Radix em DOM simulado. Não é navegador, não baixa browser e não é importado pelo frontend. Não houve atualização de bibliotecas de produção. Nenhum teste existente foi removido, alterado para enfraquecer validação, marcado skip ou desabilitado. O helper mantém o export `loadUi` compatível com os 25 testes da Etapa 1.

## Testes e QA executados

| Verificação | Resultado |
|---|---|
| Baseline, suíte completa do Site | **169/169**, zero falhas/skips |
| Suíte final | **190/190**, zero falhas/skips, **21 testes novos** |
| Inventário/SSR/CSS/contraste | 10 testes novos: 12 links nativos, 3 grupos, rotas ativas e subpáginas, contexto, um trigger, CSS compilado, nomes longos, safe areas e contraste claro/escuro |
| DOM simulado com React/Radix reais | 11 testes novos; nenhuma primitive visual substituída por mock |
| Lint | Passou, zero erros e warnings de ESLint |
| Build do Site | Passou, sem deploy |
| `git diff --check` | Passou |
| TypeScript comparado à Etapa 1 | **163 diagnósticos em ambas; nenhum novo ou resolvido**, comparação com worktree da base, normalizando somente a ordem dos membros de union exibidos em duas mensagens |
| Inspeção real de browser/telefone | **PENDENTE** |

Cobertura dos testes de DOM:

1. Expandir/recolher, nomes/ARIA corretos e links nomeados no recolhido.
2. Formulário, filtro, resposta e relógio de uma sentinela local preservados, com a mesma instância DOM e uma única montagem; redimensionamentos em 1440/1024/768/390/320.
3. Foco em links e tooltip, ausência de interceptação de Tab/Enter/setas e Ctrl/Cmd+B em campo.
4. Abertura mobile com 12 destinos, foco ativo, Escape e retorno de foco ao trigger.
5. Fechar, reabrir, remoção do portal e restauração de `pointer-events`/scroll lock.
6. Clique externo completo e limpeza de foco/scroll via Radix.
7. Cookies bloqueados não interrompem o botão de recolhimento.
8. Loop de foco nas bordas Tab/Shift+Tab pelo FocusScope real do Radix.
9. Mobile → desktop → mobile não reabre overlay nem remonta a sentinela.
10. ThemeToggle real e ReadingSettings real: escolha de 20px/Serifada/Amplo, alternância claro/escuro, recolhimento e preferência persistida intacta.
11. Hidratação de HTML SSR em desktop e mobile sem erro recuperável, com preservação do input SSR e botões interativos.

Nos testes de DOM, `usePathname`, o host de tema e o registro de ferramentas WebMCP são isolados. React, Radix Sheet/Tooltip, componentes de navegação, ReadingSettings e store de leitura são reais. A sentinela não é um simulado de produção: comprova estabilidade da árvore e de estado local, não todo o fluxo de Simulados.

O teste do backdrop foi ajustado à primitive instalada: ela pode adiar a interação externa de botão esquerdo até `click`. Enviar somente `pointerdown` era uma simulação incompleta, não evidência de regressão no Site. O caso final usa a sequência completa e passa, sem alterar a política Radix de dismissal.

JSDOM não executa layout, pintura, hit testing, safe areas reais ou ação padrão de Tab/Enter de um browser. O loop de borda é o handler Radix real; o teste de links verifica que o evento não foi interceptado. Nenhum resultado desses foi apresentado como validação visual ou comprovação de navegação real entre documentos.

### Conferência final do build

O comando normal `npm run build` retornou código 0, mas o log parou antes de concluir a fase SSR. Esse resultado isolado **não foi aceito como aprovação**. Uma execução diagnóstica expôs `fatal library error, lookup self` no processo de compilação.

A compilação completa passou ao executar o mesmo CLI Vinext com `RAYON_NUM_THREADS=1` e `UV_THREADPOOL_SIZE=1`, mantendo um timer no processo até o encerramento explícito do CLI e um limite externo de 55 segundos. O log contém as cinco fases concluídas, o relatório de rotas e `Build complete`. Não foram alterados scripts, configuração de build, dependências de produção ou código da aplicação para contornar o problema. A causa nativa exata não foi demonstrada; o paralelismo limitado é uma condição de reprodução, não uma correção incorporada ao projeto.

Log conclusivo: `p3-step2-build-single-thread.log`. As tentativas incompletas foram preservadas para diagnóstico. A comparação TypeScript final tem 163 erros em ambas as árvores; duas mensagens diferem apenas pela ordem dos membros de union. Depois de normalizar essa ordem, os relatórios são iguais.

Na retomada final havia alterações não commitadas desta Etapa 2 sobre `fa91783`; foram preservadas e revisadas, sem retornar à v38. Os resultados de testes/lint foram reconferidos nessa árvore. A consulta somente de metadados confirmou `latest_version_number: 38`, estado ativo e a URL esperada.

## Avaliação de qualidade e riscos restantes

| Gravidade | Campo/comportamento | Finding técnico | Tratamento |
|---|---|---|---|
| Fragile | Ctrl/Cmd+B em formulários | Listener global cancelava o evento | Removido do Provider; teste em campo |
| Fragile | Recolhido em janela baixa | Overflow vertical bloqueado | Rolagem mantida; destinos nomeados |
| Fragile | Drawer sem Trigger associado | Retorno de foco não tinha alvo explícito | Ref do trigger e callbacks locais de autofocus |
| Fragile | Volta de desktop para mobile | `openMobile` podia sobreviver à troca de branch | Fechar estado mobile ao sair do breakpoint |
| Fragile | Labels longos | Altura fixa/truncate e largura recolhida de 48px | Min-height, wrap, ícones sem shrink e largura de 68px |
| Pendente visual | 320/390/768/1024/1440, zoom 200% | SSR/DOM não medem wrapping, sobreposição, proporções ou hit testing | QA real obrigatório antes de qualquer publicação |

Não foi encontrado problema de negócio que exigisse correção nesta etapa. Os 163 diagnósticos TypeScript preexistentes permanecem documentados e não foram corrigidos fora de escopo.

Riscos que exigem inspeção posterior: título/monograma e densidade percebida; tooltip junto à borda; menu com muitos rótulos longos e altura curta; contraste percebido e leitor de tela; teclado virtual/Safari; safe areas; zoom 200%; restauração de scroll em aparelho. O CSS e os testes disponíveis reduziram riscos, mas não os certificam visualmente.

### Movimento

| Before | After | Why |
|---|---|---|
| Largura/margem/padding animados ao recolher | Mudança imediata | Interação frequente e iniciada por teclado; evitar animação de layout |
| Tooltip com fade/zoom padrão | Sem movimento na tooltip de navegação | Identificação imediata do destino no recolhido |
| Rail com alvo longo invisível | Não utilizada no AppShell | Menos ambiguidade e menos superfície interceptora |

Veredito de código: **Approve** para o escopo de movimento do diff, sem nova animação e com reduced-motion preservado. Não equivale a aprovação de sensação visual. Primitives auxiliares não utilizadas não foram reescritas indiscriminadamente.

## Produção e próxima etapa

A v38 hospedada continua intacta. Nenhuma nova versão hospedada foi salva. Nenhum deploy de Site/Worker, operação em D1/R2, migration, seed ou alteração de dados ocorreu. Não mudaram APIs, serviços, taxonomia, conteúdo, leitura ou lógica das páginas.

Proposta da **Etapa 3**, somente após revisão: Dashboard. Aplicar a composição editorial às métricas, atividade e recomendações, reutilizando a fundação e o AppShell, preservando fórmulas, dados, estados e endpoints. Primeiro validar em prévia real claro/escuro e larguras solicitadas. Não executar essa etapa nem publicar sem nova autorização.

**Publicação bloqueada até inspeção visual posterior e autorização expressa.**
