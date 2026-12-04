# Login com Cloudflare Access

O site não usa mais o "Entrar com ChatGPT". Quem faz o login agora é o
**Cloudflare Access** (Zero Trust): a Cloudflare mostra a tela de entrada
(código enviado por e-mail, Google, GitHub etc.) **antes** de qualquer página
do site abrir. O site só recebe pedidos de quem passou pela política e confere,
no servidor, o token assinado que a Cloudflare envia.

## Como funciona no código

| Arquivo | O que faz |
| --- | --- |
| `app/auth.ts` | `getCurrentUser()` lê o header `Cf-Access-Jwt-Assertion`, confere a assinatura RS256 com as chaves públicas da sua equipe (`https://<equipe>.cloudflareaccess.com/cdn-cgi/access/certs`, em cache por 10 min), o emissor (`iss`), a audiência (`aud`), a validade (`exp`/`nbf`) e, opcionalmente, a lista de e-mails permitidos. |
| `lib/server/banco-api.ts` | O proxy `/api/*` chama `getCurrentUser()`; sem usuário válido responde 401 e nada chega ao Worker. |
| `components/app-shell.tsx` | Botão **Sair** na barra lateral, que leva a `/cdn-cgi/access/logout`. |
| `worker/shims/auth.ts` | No Worker de dados continua valendo só o Bearer secret do proxy (nada muda lá). |

Se `CF_ACCESS_TEAM_DOMAIN` ou `CF_ACCESS_AUD` não estiverem configurados, o
acesso é **negado** (falha fechada). Não existe senha guardada no projeto nem
no D1.

## Variáveis do frontend

| Nome | Exemplo | Obrigatória |
| --- | --- | --- |
| `CF_ACCESS_TEAM_DOMAIN` | `minha-equipe.cloudflareaccess.com` | Sim |
| `CF_ACCESS_AUD` | o "Application Audience (AUD) Tag" da aplicação | Sim |
| `AUTH_ALLOWED_EMAILS` | `voce@gmail.com,outra@pessoa.com` | Não, mas recomendado: é uma segunda barreira além da política do Access |
| `AUTH_DEV_EMAIL` | `voce@gmail.com` | Só para `pnpm dev` local |

Nenhuma delas é segredo de verdade (o AUD não dá acesso a nada sozinho), mas
podem ficar como variáveis normais do Worker do frontend.

## Passo a passo no painel da Cloudflare

1. **Publique o frontend como Worker na sua conta** (veja
   `GUIA-HOSPEDAGEM.md`, seção 5). O Worker de dados
   (`banco-questoes-db-api`) continua como está.
2. **Ative o Access no Worker do frontend**: *Workers & Pages* → seu Worker do
   site → aba **Access** → *Protect this Worker behind Access* → **All
   traffic** → em *Authentication policy* escolha ou crie uma política →
   **Apply Access**. Isso protege o endereço `workers.dev`, os previews e
   domínios próprios do Worker.
3. **Restrinja a política ao seu e-mail**: em *Zero Trust* → *Access* →
   *Applications* → abra a aplicação criada → *Policies*. Deixe uma regra
   **Allow** com *Include* → *Emails* → o seu e-mail (e de quem mais você
   quiser liberar). Em *Login methods*, o "One-time PIN" (código por e-mail)
   já funciona sem configurar nada; Google ou GitHub podem ser adicionados em
   *Zero Trust* → *Settings* → *Authentication*.
4. **Copie os dois valores**:
   - **AUD**: na mesma aplicação, em *Basic information* / *Overview*, campo
     *Application Audience (AUD) Tag*.
   - **Team domain**: *Zero Trust* → *Settings* → *Custom Pages* (ou
     *Team name and domain*), algo como `minha-equipe.cloudflareaccess.com`.
5. **Configure as variáveis no Worker do frontend**: *Workers & Pages* → Worker
   do site → *Settings* → *Variables and Secrets* → adicione
   `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` e `AUTH_ALLOWED_EMAILS`. Faça
   deploy de novo se o painel pedir.
6. **Teste**: abra o site numa janela anônima. A Cloudflare deve pedir o
   e-mail e mandar um código. Depois de entrar, as questões devem carregar. O
   botão **Sair** encerra a sessão.

O plano gratuito do Zero Trust cobre até 50 usuários.

## Desenvolvimento local

Em `pnpm dev` não há Cloudflare na frente. Para testar com login simulado,
crie um `.dev.vars` (ou `.env.local`) do frontend com
`AUTH_DEV_EMAIL="seu@email"`. Esse atalho só funciona no modo de
desenvolvimento do Vite e para pedidos em `localhost`/`127.0.0.1`; ele é
removido do build de produção. Sem `AUTH_DEV_EMAIL`, as APIs respondem 401
também localmente.

## Testes

`tests/access-auth.test.ts` gera chaves RSA, assina tokens e confere que só um
token da sua equipe, com o AUD certo, dentro da validade e com e-mail
permitido libera o acesso (assinatura trocada, payload adulterado, AUD ou
emissor errado, token vencido, `alg` diferente e falta de configuração são
recusados).
