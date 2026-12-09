# Fase 2 · Etapa 1 — Fundação P3 Tinta Azul

Estado: implementação para revisão, **não publicada**. Sem início da Etapa 2.

## Base, escopo e recuperação

- Base conferida antes das alterações: `4025daa8a7263377ea0f56956976000fa4d57e77` (v38), árvore limpa, sem commits posteriores.
- Referência de recuperação: branch `checkpoint/v38-before-p3-20261015`, nesse mesmo commit.
- Bundle pré-alteração: `banco-v38-before-p3.bundle`, verificado com `git bundle verify`; contém o histórico completo da referência.
- Implementação na branch `uiux/p3-foundation-step1`. O commit final e o bundle de entrega são identificados no handoff.
- Não houve alteração de dependências, lockfile, manifest de hospedagem, backend, dados ou contratos de API.
- Esta etapa não salva nem publica uma nova versão hospedada. O checkpoint é de código, recuperável por Git/bundle.

## Referências efetivamente reutilizadas

Foram reutilizados o HTML, `tokens-cores.json`, `design-system.json` e o relatório da Fase 1B. Instruções oficiais lidas: `emil-design-eng`, `apple-design`, `review-animations` (e `STANDARDS.md`), `break-ui` e `mobile-native`; revisão fixada do repositório de Emil: `2d228630ba1446365f614a108cb8252f1feda202`.

Aplicação concreta: hierarquia editorial sem fonte remota; controles administrativos compactos; foco sólido; texto literal e crescimento natural; hover por capacidade; feedback de pressão imediato; ausência de animação de abertura em controles frequentes; dimensões de toque e campos de 16px. Materiais translúcidos, springs e bibliotecas de movimento não foram introduzidos: não servem ao escopo aprovado.

## Before / After

| Before | After | Why |
|---|---|---|
| Marca verde `#245D60` / `#A2CECA` | P3 `#345B88` / `#A5BCE0` | Identidade aprovada; verde reservado a sucesso/acerto |
| Canvas bege/esverdeado; superfícies e sidebar verdes | Canvas, superfícies e sidebar da P3 em ambos os temas | Uma identidade compartilhada sem reorganizar páginas |
| Botão padrão com altura fixa de 40px | Altura mínima de 36px; variantes pequenas preservadas | Densidade de workspace e crescimento quando o rótulo exigir |
| Campo escuro preenchido a partir de `input/30` | Campo em superfície `card`; `input` só como borda funcional | Separar papéis de preenchimento e contorno |
| Foco de 3px com transparência, dependente de box-shadow | Outline sólido de 2px, offset 3px | Foco perceptível mesmo onde o CSS existente remove box-shadow |
| Disabled com opacidade 50% | Texto/fundo semânticos opacos | Legibilidade previsível, inclusive em checked/hover |
| Sheet com abertura de 500ms; zoom/fade em seletores e popovers | Abertura/fechamento imediatos nas primitives ajustadas | Evitar espera em ações recorrentes e por teclado |
| Título compartilhado de até 36px | Editorial 32px desktop / 28px mobile; token administrativo de 29px disponível | Hierarquia contida; adoção contextual administrativa fica para as próximas etapas |
| Tabela com 16px de padding vertical e texto de 14px | 12px vertical, texto de 13px, números tabulares | Densidade administrativa; regras mobile existentes preservadas |
| Fechar de Dialog com ícone pequeno | Alvo 44px, nome “Fechar”, reserva condicional no cabeçalho | Toque sem sacrificar títulos longos |
| Elevação genérica em overlays | Dois tokens discretos de elevação; cards continuam sem sombra | Profundidade só em camadas flutuantes |

Isto é uma descrição objetiva do código, **não uma comparação de screenshots**. Nenhuma inspeção visual real foi realizada.

## Tokens e fonte de verdade

`app/globals.css` permanece a única fonte runtime dos tokens. Os nomes públicos existentes (`background`, `card`, `primary`, `input`, `sidebar`, etc.) foram mantidos para compatibilidade. `@theme inline` faz a ponte com as utilities Tailwind. Aliases são resolvidos também em `.dark`, permitindo tema aplicado no elemento raiz ou em uma prévia aninhada.

| Papel / token público | Claro | Escuro |
|---|---|---|
| Canvas `background` | `#F1F3F6` | `#141D2C` |
| Superfície `card` | `#FBFCFF` | `#1C293B` |
| Texto `foreground` | `#202C40` | `#E6EDF9` |
| Texto secundário `muted-foreground` | `#58677C` | `#AFBED1` |
| Divisória `border` | `#D8E0EC` | `#3B4E68` |
| Marca `primary` | `#345B88` | `#A5BCE0` |
| Seleção `secondary` | `#E5EDF8` | `#293C59` |
| Sidebar `sidebar` | `#E9EDF3` | `#101827` |
| Camada flutuante `popover` | `#FFFFFF` | `#26354B` |
| Texto sobre marca `primary-foreground` | `#FFFFFF` | `#192A44` |
| Hover de marca `primary-hover` | `#2C507A` | `#B7CBEA` |
| Pressionado `primary-active` | `#244266` | `#93AED7` |
| Borda de controle `input` | `#6A7B93` | `#8297B2` |
| Foco `ring` | `#345B88` | `#A5BCE0` |
| Texto desabilitado `disabled-foreground` | `#626873` | `#ADB3BE` |
| Fundo desabilitado `disabled-background` | `#E9E9EB` | `#343941` |

Os oito tokens principais reproduzem exatamente a aprovação. Houve dois refinamentos auxiliares em relação à Fase 1B, exigidos pela aplicação em mais contextos: borda clara de controle `#7B8B9F → #6A7B93` e texto disabled claro `#696E78 → #626873`. O primeiro tinha 2,63:1 sobre a seleção da sidebar; o segundo 4,22:1 sobre seu fundo. Agora atingem respectivamente 3,26:1 e 4,62:1. Não se mudou a paleta de identidade para resolver isso.

Outros papéis centralizados:

- `success`, `success-bg`, `success-border`: verde semântico, independente da marca.
- `warning`, `warning-bg`, `warning-border`: aviso.
- `error`, `error-bg`, `error-border`: erro; `destructive` e `destructive-foreground` são aliases desses papéis. `destructive-hover` e `destructive-active` mantêm contraste nas ações destrutivas.
- `info`, `info-bg`, `info-border`: informação, alinhada à família azul. Os pares diretos de informação continuam explícitos para preservar o teste de contraste existente.
- `sidebar-foreground`, `sidebar-muted`, `sidebar-accent`, `sidebar-accent-foreground`; marca, borda e foco da sidebar são aliases. Sua estrutura não mudou.
- `overlay`, `elevation-popover`, `elevation-dialog`: scrim e elevação de camadas flutuantes. Nenhum glassmorphism.
- `space-1 … space-8`: 4/8/12/16/20/24/28/32px; escala em rem. Tailwind mantém sua escala compatível de 4px.
- Raios públicos existentes preservados: 4px pequeno, 6px controle, 8px card/modal. Sem novos raios locais.
- `control-height`: 36px; `control-height-xs/sm/lg`: 24/32/40px; `control-touch-height`: 44px. Botões de texto usam **mínimo**, não altura fixa.
- `control-text-size` e `table-text-size`: 13px; `table-cell-padding-y`: 12px. Campos de toque e textarea mantêm 16px.
- `heading-size/admin-size/mobile-size`: 32/29/28px; leading 1,15; tracking −0,025em; Georgia já instalada no sistema, com fallbacks. `heading-admin` é opt-in, sem inferir rotas ou mudar páginas administrativas nesta etapa.
- `focus-width/offset`: 2/3px; `duration-hover`: 100ms; `ease-feedback` usa a curva da referência oficial. Feedback active e focus é imediato; hover com mouse pode transicionar somente cor/fundo/borda. Nenhum `transition-all` foi adicionado.

## Componentes e compatibilidades

Primitives ajustadas: Button, Input, Textarea, Select, NativeSelect, Checkbox, RadioGroup, Card/CardTitle, Badge, Alert, Dialog, AlertDialog, Sheet, Popover e Table. `PageHeading` adota a utility editorial compartilhada.

As funções, exports, props públicas, variantes, `asChild`, encaminhamento de eventos/ref e controles Radix foram preservados. Não há wrappers de navegação, hooks, fetches ou estados globais novos. Foco modal, retorno de foco, Escape, semântica e gerenciamento de roving focus continuam sob responsabilidade das mesmas primitives Radix.

Utilities `control-focus`, `control-disabled`, `control-feedback`, `heading-editorial`, `heading-admin` e `metric-value` ficam na camada de utilities, sem seletor global que imponha aparência a todo `h1`. `className` continua permitindo ajustes de contexto. Os estilos de contenção/responsividade já existentes no produto foram mantidos.

### Preservações verificadas

- `lib/reading-preferences.ts`, hooks e `ReadingSettings` não mudaram: chave `banco-questoes:reading:v1`, tamanhos 14/16/18/20, fontes, espaçamentos, reset e persistência intactos.
- Wrappers de Solver/Simulado não mudaram. `.question-reading .study-prose { max-width: 100%; }` e as duas regras da v35 para o primeiro texto-base permanecem.
- `white-space: pre-wrap`, Unicode e conteúdo literal permanecem. Não foi incorporada a v36 experimental.
- Editor de textos-base da v37, parser, importação e páginas de produto não foram alterados.
- AppShell/sidebar não foram redesenhados; apenas consomem a nova cor dos tokens.
- Nenhum arquivo de API, `lib`, `hooks`, `db`, `drizzle` ou `worker` mudou. Sem atualização de pacotes.

## Arquivos alterados/adicionados

| Grupo | Arquivos |
|---|---|
| Fundação | `app/globals.css`, `components/page-heading.tsx` |
| Controles | `components/ui/button.tsx`, `input.tsx`, `textarea.tsx`, `select.tsx`, `native-select.tsx`, `checkbox.tsx`, `radio-group.tsx` |
| Superfícies/feedback | `components/ui/card.tsx`, `badge.tsx`, `alert.tsx` |
| Camadas | `components/ui/dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`, `popover.tsx` |
| Tabela | `components/ui/table.tsx` |
| Execução de testes | `package.json`, `scripts/test-site.mjs` |
| Regressões novas | `tests/design-system.test.ts`, `tests/ui-primitives.test.ts`, `tests/helpers/design-theme.ts`, `tests/helpers/ui-module.ts` |
| Documentação | este arquivo |

`package.json` recebeu somente scripts. `npm test` / `npm run test:site` enumeram todos os testes aplicáveis ao Site. A integração separada `worker-integration.test.ts` compila o Worker externo e inicia Miniflare, por isso é executável por `npm run test:worker`, mas não foi rodada nesta tarefa de frontend. Os testes de adapter, mídia e persistência do Site continuam incluídos. Nenhum teste existente foi modificado, removido, marcado skip ou desabilitado.

## Validação executada

| Verificação | Resultado |
|---|---|
| Baseline v38, suíte do Site | **144/144**, zero falhas/skips |
| Fundação, suíte completa do Site | **169/169**, zero falhas/skips; **25 novos testes** |
| Contraste ampliado | **80/80 pares**, 52 de texto ≥4,5:1 e 28 de controle/foco ≥3:1; mínimo de texto 4,62:1 |
| CSS de utilities | Compilado com o PostCSS/Tailwind já instalado; foco/disabled/hover emitidos corretamente |
| Primitives reais | SSR com React/Radix, 48 combinações de Button, props/eventos/ref, checkbox misto, radio/select, forms nativos, diálogo/Sheet/popover, tabela e textos difíceis |
| Lint | Passou, zero erros e zero warnings de ESLint |
| Build do Site | Passou (`npm run build`, Vinext); sem deploy |
| `git diff --check` | Passou |
| Checagem TypeScript adicional | **Não passa na base nem no checkpoint**: os mesmos 163 diagnósticos, zero introduzidos; comparados em worktree limpa da v38 |
| Browser QA 1440 / 768 / 390, ambos os temas | **Pendente**, ferramenta de navegador apropriada indisponível |
| Teclado/foco interativo real / aparelho físico | **Pendente**; SSR, callbacks e CSS não comprovam Tab/Escape/setas nem toque real |

O aviso de npm sobre a configuração ambiental `http-proxy` e a limitação de classificação automática de rotas do Vinext não impediram lint/build. A checagem TypeScript foi adicional ao conjunto solicitado; os erros preexistentes não foram “corrigidos” nesta tarefa, pois atingem domínio, APIs e Worker fora de escopo.

### Casos difíceis e riscos

| Gravidade | Campo / caso | Constatação | Tratamento / limite |
|---|---|---|---|
| Fragile | Borda de campo sobre seleção suave | Contraste insuficiente da cor auxiliar da prévia em novos fundos | Token claro fortalecido; ver testes de contraste |
| Fragile | Texto disabled | Opacidade anterior e token da prévia reduziam legibilidade | Fundo/texto opacos, com overrides para checked e hover |
| Fragile | Título longo de diálogo com botão Fechar de 44px | Possível sobreposição ao ampliar o alvo | Reserva condicional no Header e wrap do DialogTitle; ver `dialog.tsx` / `sheet.tsx` |
| Não comprovado visualmente | 390px, 768px, 1440px e zoom 200% | CSS/SSR não medem overflow nem proporções percebidas | Revisão visual obrigatória antes de publicar |

Dados de teste incluem nomes de classificação longos, Q10000, Unicode/acentos, HTML/Markdown literais, texto multilinha, botão com label longo, estado misto e disabled. A amostra difícil da Fase 1B permanece disponível, mas não foi inserida como toggle no Site.

O que se manteve: leitura sem altura fixa, grid flexível de alternativas, paddings do card de estudo, tabelas responsivas existentes e APIs dos componentes. Nenhum valor real de produção foi usado como fixture. Não se declarou “quebra visual corrigida em aparelho” a partir de SSR.

### Revisão de movimento

| Before | After | Why |
|---|---|---|
| Seletores/popovers com zoom/fade | Estado direto | Controle frequente, inclusive por teclado |
| Sheet de 500ms | Estado direto | Remover espera criada pela apresentação |
| Transições de cor aplicadas a toda interação de Button | Hover com capacidade de mouse; active/focus imediatos | Feedback sem animar seleção por teclado |

Veredito de código: sem nova regressão de movimento identificada no diff. Aprovação de sensação visual permanece pendente. Transições de componentes fora desta etapa não foram auditadas nem removidas indiscriminadamente.

## Próxima etapa proposta — não iniciada

AppShell, sidebar e navegação global: aplicar a hierarquia híbrida à composição, revisar grupos/largura/colapso, estados ativos, cabeçalho e drawer mobile; preservar links nativos, caminhos, seleção, formulários montados e foco. Primeiro validar em prévia isolada 1440/768/390, claro/escuro, teclado, zoom 200%, títulos longos e movimento reduzido. Sem introduzir roteamento SPA por handlers. Manter o estado dos componentes de produto e o relógio dos simulados fora da migração de layout.

**Aguardar revisão desta fundação e autorização expressa antes da Etapa 2 e de qualquer publicação.**
