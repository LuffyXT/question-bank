# Matriz de interações v21

Inventário das 15 rotas de página e 142 tipos de controle listados. Cada item abaixo é um **tipo de controle** no código, não a contagem de instâncias repetidas por linha ou questão. A auditoria estática e os testes locais não substituem o clique real no Site privado.

| Rota | Controles inventariados | Verificação local | Clique no Site |
| --- | --- | --- | --- |
| `/` | Resolver agora; configurar 20 questões; revisão recomendada; ver histórico; cadastrar questão; abrir banco; continuar estudando; revisar erros; criar simulado; importar prova; primeira questão | Links reais inspecionados | Pendente |
| `/banco` | Buscar; filtrar disciplina; filtrar status; filtrar comentário; limpar; selecionar página; selecionar questão; visualizar; editar; duplicar; excluir; marcar revisão; ação em lote; paginação; fechar diálogo | Rotas e semântica verificadas | Pendente |
| `/nova` | Disciplina; assunto; subassunto; texto-base; alternativas; adicionar; remover; imagem; salvar | Formulário e submit inspecionados | Pendente |
| `/questoes/[id]/editar` | Abrir questão; editar campos; alterar alternativas; imagem; salvar; confirmar correção oficial | Submit protegido contra repetição | Pendente |
| `/resolver` | Todas/seleção de disciplinas; selecionar todas; limpar seleção; assuntos; subassuntos; visualização; quantidade; comentário; revisão; oficial; iniciar; responder; em branco; próxima; encerrar; ver comentário; ver histórico | Seleção e distribuição testadas no D1 local | Pendente |
| `/historico` | Filtrar disciplina; filtrar resultado; limpar filtros; selecionar; selecionar página; excluir individual; excluir selecionadas; limpar filtradas; limpar tudo; paginação; confirmar/cancelar | Exclusões cobertas pela suíte existente | Pendente |
| `/caderno` | Filtrar disciplina; assunto; período; prioridade/evolução; limpar filtros; quantidade; iniciar revisão; desmarcar revisão | Links de revisão auditados | Pendente |
| `/revisao` | Revisar agora; consultar questões sugeridas | Link de revisão auditado | Pendente |
| `/simulados` | Histórico; modo automático; modo personalizado; todas/escolher disciplinas; selecionar todas; limpar seleção; quantidade; adicionar bloco; disciplina/assunto/subassunto do bloco; excluir bloco; cronômetro; filtros; criar; reduzir quantidade; alterar filtros; recentes | Alocações e insuficiência testadas no D1 local | Pendente |
| `/simulados/historico` | Criar; abrir/revisar; consultar impacto; excluir; cancelar/confirmar; paginação | Exclusão/paginação cobertas pela suíte existente | Pendente |
| `/simulados/[id]` | Voltar; responder; mapa; anterior; próxima; finalizar; cancelar/confirmar; histórico; comentário | Relatório por disciplina e persistência inspecionados | Pendente |
| `/importar` | Escolher arquivo; importar; abrir staging; cancelar; selecionar revisão; editar candidata; criar/vincular entidade; avançar; voltar; selecionar conferência; concluir; nova importação | Fluxos existentes preservados; sem mutação aqui | Pendente |
| `/configuracoes` | Tema; tipo de entidade; criar; renomear; ativar/desativar; excluir; mesclar; limpar staging; limpar logs; confirmar/cancelar | Submit de criação corrigido; exclusões existentes | Pendente |
| `/classificar` | Reclassificar; seleção; confirmar; aplicar lote; criar disciplina; editar classificação | Submit explícito existente | Pendente |
| `/estatisticas` | Período; origem; data inicial; data final | Nenhuma alteração funcional | Pendente |

O menu lateral, a alternância de tema, o botão de recolher e o link de pular conteúdo são controles compartilhados em todas as rotas. Testes de Tab, Shift+Tab, Enter, Space, Escape, temas e viewports 360/390/412/768 px também dependem de navegador com acesso ao Site. O acesso do navegador de QA ao proprietário não foi concluído nesta sessão.

**Não executar o QA remoto sobre v20 para validar código v21 ainda não publicado.** Após instalar o Worker compatível e disponibilizar um navegador autenticado, confirmar cada linha por clique e registrar o resultado. Criar e limpar `QA_UI_V21` somente pelo próprio Site.
