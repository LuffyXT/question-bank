# P3 Tinta Azul — Etapa 5A — Geometria dos checkboxes de Simulados

16/10/2026. Correção local, sem publicação, versão hospedada nova ou início da Etapa 6.

## Base e causa-raiz

Base confirmada com árvore limpa: commit `7830768b5b7b5adb45fedc1fe46136e427befbdc`, branch `uiux/p3-simulations-step5`, tag `checkpoint/p3-simulations-step5-20261016`. As cinco etapas anteriores permanecem no histórico.

O Checkbox Radix real é um `button[data-slot="checkbox"][role="checkbox"]`, com classe `size-4`. A regra local `[data-simulation-builder] button` aplicava `height:auto` e `min-height:2.75rem` também a esse elemento, sobrepondo a geometria quadrada. Isso explica a medição de 16 × 44 px em Chromium fornecida na revisão. Não foi repetida uma medição real nesta sessão.

## Diff mínimo de produto

Somente `components/simulations.css`: uma linha substituída e uma adicionada.

```diff
-[data-simulation-builder] button { white-space: normal; height: auto; min-height: 2.75rem; }
+[data-simulation-builder] button[data-slot=button] { white-space: normal; height: auto; min-height: 2.75rem; }
+[data-simulation-builder] label:has(> [data-slot=checkbox]) { min-height: var(--control-touch-height); }
```

O seletor positivo agora atinge apenas o componente de botão de ação, mantendo seus estilos. O indicador de seleção recupera as regras globais já existentes. A altura acessível fica no rótulo clicável, sem alongar o indicador.

A auditoria também encontrou os SelectTrigger Radix dentro do construtor: eles continuam cobertos por sua regra própria `[role=combobox]`, que já define os mesmos 44 px, altura automática e quebra de texto. Rádios nativos são inputs e nunca receberam a regra de button. Botões de limpar catálogos, adicionar/remover blocos e criar continuam com a geometria de ação. Links `asChild` mantêm o comportamento anterior, pois o seletor novo também exige o elemento `button`. Nenhum outro controle precisou de alteração.

Não há mudança em componentes globais, TSX de produto, Radix, callbacks, filtros, estado, lógica de Simulados, cronômetro, respostas, APIs, servidor, Worker, D1, R2, migrations, dados, dependências ou scripts de produção.

## Geometria corrigida e área de interação

| Contexto | Geometria declarada após a correção | Limite da evidência |
| --- | --- | --- |
| Desktop 1440 px | Indicador 1rem × 1rem, equivalente a 16 × 16 CSS px com raiz padrão | Verificado em CSS compilado; não medido em navegador |
| Mobile 390 e 320 px | Indicador 1,5rem × 1,5rem, equivalente a 24 × 24 CSS px com raiz padrão | Regra mobile P3 preservada; não medido em navegador |
| Rótulos dos checkboxes | Altura mínima `var(--control-touch-height)` = 2,75rem = 44 CSS px com raiz padrão | Seletor e clique por rótulo testados em DOM; dimensão física pendente |
| Botões de ação e combobox | Altura mínima existente de 2,75rem preservada | Regras e correspondência aos elementos reais testadas |

Nenhuma largura, padding horizontal, limite de conteúdo ou regra de overflow foi acrescentada. A alteração deixa de impor altura ao indicador e conserva rótulos flexíveis. Não se infere ausência de overflow real apenas dessa inspeção; ela permanece pendente em navegador.

## Regressão e validações

Novo arquivo: `tests/simulation-checkbox.test.ts`, com 11 testes. Os 274 testes anteriores permanecem sem edição.

- Teste executado contra o CSS do commit base reproduz a falha: o checkbox de disciplina recebe `height:auto` e `min-height:2.75rem`. O mesmo teste passa com a correção. Log anterior incluído como reprodução diagnóstica, separado da suíte integral.
- Seletores CSS são comparados com os elementos Radix realmente montados, cobrindo os 16 checkboxes de disciplinas, seis filtros booleanos e opções de bancas, órgãos, concursos e anos.
- Cliques no rótulo alternam checked/unchecked; nenhuma requisição de mutação é introduzida.
- Foco DOM, tabindex, classes de focus-visible e disabled preservados. Fixtures do componente original verificam disabled selecionado e não selecionado sem callback.
- Geometria quadrada declarada verificada no CSS compilado, com a regra mobile existente e o mínimo de 44 px no rótulo.
- Seis combinações de tema claro/escuro e larguras simuladas 1440/390/320 mantêm seleção e exclusão da regra de altura incompatível. DOM simulado não calcula layout, pintura ou Tab nativo.
- Teste de isolamento compara TSX de Simulados, componente de catálogo, Checkbox global, tokens globais, preferências e servidor byte a byte com a base.

| Validação | Resultado |
| --- | --- |
| Suíte integral | **285/285**, 274 existentes + 11 novos, zero skips |
| Lint | Aprovado |
| `git diff --check` | Aprovado |
| TypeScript | 161 diagnósticos na base e 161 atuais; nenhum novo ou removido |
| Build completo | Aprovado: cinco fases, `Build complete`, código 0; paralelismo limitado sem alterar scripts |
| Produção | Consulta somente leitura confirma status ativo e última versão 38 |

Comparação TypeScript por multiconjunto, normalizando apenas linha/coluna; execução com `npx tsc --noEmit --incremental false` nos dois checkouts. Código 2 pelos 161 diagnósticos preexistentes, sem declaração de TypeScript limpo. Logs acompanham o pacote.

## QA visual e acessibilidade pendentes

**Sem screenshots ou dimensões computadas reais nesta sessão.** O ambiente gerenciado está com `SITES_MANAGED_LINUX_CONTAINER=1`. A [skill Sites](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md) determina: “If `$control-browser` is unavailable, skip browser QA: do not start a preview server, install a browser, or improvise another browser-control path.” Essa ferramenta não está disponível; nenhum servidor, instalação ou navegador alternativo foi iniciado.

Foi gerada `Banco_de_Questoes_P3_Checkboxes_Etapa5A.html`: prévia estática focalizada, com componentes reais, CSS compilado e fixtures locais. Mostra configuração com selecionados/não selecionados e uma cena separada de laboratório com o Checkbox original disabled nos dois estados. Controles externos permitem 1440/390/320 e claro/escuro. Não contém API ou hidratação React e não substitui QA interativo.

Pendente: confirmar as dimensões computadas e capturar screenshots em Chromium, verificar foco visual, teclado nativo, Tab/Espaço, hover, disabled, clique nas extremidades do rótulo e ausência de overflow nas três larguras e dois temas. Não publicar com base apenas no teste DOM ou na prévia.

## Checkpoint e recuperação

Branch: `uiux/p3-simulations-checkbox-step5a`.

Tag: `checkpoint/p3-simulations-checkbox-step5a-20261016`.

Bundle: `banco-p3-simulations-step5a.bundle`, com branch, tag e histórico completo. SHA final e confirmação do clone de recuperação constam no `CHECKPOINT.txt` do pacote e na cópia de entrega deste relatório.

Recuperar com `git clone --branch uiux/p3-simulations-checkbox-step5a banco-p3-simulations-step5a.bundle banco-etapa5a` e conferir HEAD e a tag. Verificar com `git bundle verify` e `git bundle list-heads`.

Produção permanece na v38. Nenhuma versão hospedada foi salva/publicada, nenhum push remoto executado e nenhuma operação realizada sobre dados de produção. Aguardar revisão da Etapa 5A; Etapa 6 não executada.
