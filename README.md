# Finanças pessoais com Open Finance

App de controle financeiro pessoal feito com **Next.js** que lê suas contas e cartões pelo Open Finance usando a **[Pluggy](https://pluggy.ai)**. Mostra patrimônio, gastos por categoria, faturas, investimentos, dívidas, metas, orçamento e tem um assistente com IA para perguntar sobre seus próprios números.

É um projeto pessoal, aberto para você usar, estudar e adaptar. **Cada pessoa roda a sua própria cópia, com as suas próprias credenciais**: não existe servidor central nem conta compartilhada. Seus dados nunca passam por quem publicou este código.

> Sem relação oficial com a Pluggy. Não é aconselhamento financeiro. Mexe com dados sensíveis: leia a seção [Segurança](#segurança) antes de colocar na internet.

## O que tem

- **Visão geral**: patrimônio líquido, saldo, investido, dívidas, gastos do mês contra o anterior, entradas × saídas, assinaturas.
- **Transações**: por dia, com busca e filtros (categoria, cartão, conta, tipo), parcelas e pendentes; categorias e regras editáveis.
- **Faturas**: por mês de vencimento, com apelido por cartão e próximos 6 meses.
- **Orçamento, metas e agenda**: limites por categoria, metas de economia e próximos vencimentos (faturas, contas fixas, empréstimos).
- **Relatórios e exportação**: 12 meses por categoria e cartão; CSV (Excel/Planilhas) e página para salvar em PDF.
- **Dividir gastos entre pessoas**: cada pessoa com seus cartões, com importação de extratos OFX.
- **Assistente com IA**: local (Ollama, grátis, os dados não saem do PC), Claude ou Groq.
- **Avisos**: e-mail diário e notificação push no celular (PWA) antes de faturas e contas vencerem.
- **Modo demonstração**: "Esconder valores" (Shift+H) mascara valores, nomes e contas no servidor.
- **Vários usuários** (na nuvem): cada pessoa com seus dados e suas credenciais da Pluggy, criptografadas no banco.

## Como funciona

```
Seu app (servidor)                       Pluggy                      Bancos
CLIENT_ID + CLIENT_SECRET ──auth──▶  devolve uma API key (vale 2 h)
API key ──▶ /items, /accounts, /transactions, /bills, /investments, /loans ◀── Open Finance ── seus bancos
```

- **Item** é uma conexão com um banco. **Account** é uma conta corrente ou cartão dentro do item.
- O `CLIENT_SECRET` só existe no servidor e nunca vai para o navegador.
- Os bancos são conectados dentro do app, pelo botão **Conectar banco** (widget Pluggy Connect, com o [MeuPluggy](https://meu.pluggy.ai) para contas reais); o app guarda o ID de cada item sozinho.
- No MeuPluggy os dados renovam uma vez por dia; o app mostra até quando vão os dados de cada banco.

## Rodando no seu PC

Precisa do **Node.js 22.23+ ou 24.22+** (exigência do `pluggy-sdk`).

1. Crie a conta na Pluggy, a aplicação e conecte seus bancos (ou use o modo demo). Passo a passo em **[docs/pluggy.md](docs/pluggy.md)**: você sai com **Client ID** e **Client Secret**.
2. Instale e configure:

   ```bash
   git clone https://github.com/magnosillas/financa-open.git
   cd financa-open
   npm install
   cp .env.example .env.local      # no Windows: copy .env.example .env.local
   ```

3. Preencha no `.env.local`: `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` (ou cadastre em **Minha conta**).
4. Rode:

   ```bash
   npm run dev
   ```

5. Abra http://localhost:3333, vá em **Minha conta > Bancos conectados > Conectar banco** para ligar seus bancos e clique em **Sincronizar**. Os dados ficam em `data/` (ignorada pelo git), só no seu PC.

Para usar sempre, `npm run build` e depois `npm start` (no Windows, `iniciar.cmd` faz isso). Para abrir no celular sem expor na internet, use uma rede privada como o [Tailscale](https://tailscale.com) (`tailscale serve --bg 3333`); nunca `tailscale funnel`, que deixa público.

### IA do assistente

Guia da Groq (conta, chave e limites do plano grátis): **[docs/groq.md](docs/groq.md)**.

Configure `AI_PROVIDER` no `.env.local`:

| Valor | O que é | Variáveis |
|---|---|---|
| `ollama` (padrão) | Modelo local, grátis, nada sai do PC. Instale o [Ollama](https://ollama.com) e rode `ollama pull qwen3:4b`. | `OLLAMA_URL`, `OLLAMA_MODEL` |
| `anthropic` | Claude | `ANTHROPIC_API_KEY` |
| `groq` | Nuvem, plano grátis | `GROQ_API_KEY`, `GROQ_MODEL` |
| `off` | Desligado | |

Com Anthropic ou Groq, a cada pergunta vai um resumo (saldos, faturas, totais por mês e categoria) e o que as ferramentas do assistente devolverem (até 40 transações por consulta, com nome do estabelecimento e final do cartão). Com `AI_PRIVATE=1` vão só totais e categorias. As credenciais da Pluggy nunca saem. Modelos pequenos erram conta: os totais vêm prontos do app, mas confira valores importantes nas telas.

## Publicando a sua própria versão (Vercel)

Pensado para uma instalação sua (e, se quiser, de poucas pessoas de confiança).

[![Deploy com a Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmagnosillas%2Ffinanca-open&env=SECRETS_KEY,CRON_SECRET,ADMIN_EMAILS,CF_ACCESS_TEAM_DOMAIN,CF_ACCESS_AUD&envDescription=Veja%20o%20passo%20a%20passo%20no%20README&envLink=https%3A%2F%2Fgithub.com%2Fmagnosillas%2Ffinanca-open%23publicando-a-sua-pr%C3%B3pria-vers%C3%A3o-vercel)

O botão clona o repositório e pede as variáveis principais; o banco (passo 2) e o Cloudflare Access (passo 3) você ainda configura à mão.

> **Várias pessoas só funcionam com Postgres.** No modo arquivo (PC) há uma instalação para uma pessoa; a pasta `data/import` e os arquivos em `data/` são globais.

1. **Fork** deste repositório e importe na [Vercel](https://vercel.com).
2. **Banco**: adicione um Postgres (por exemplo, Neon pela aba Storage). Isso cria a `DATABASE_URL`. Sem banco, a nuvem não guarda nada.
3. **Proteção com Cloudflare Access** (obrigatória na nuvem): coloque o domínio do app atrás do [Cloudflare Zero Trust Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) liberando só os seus e-mails. Copie o domínio da equipe e o **AUD** da aplicação para `CF_ACCESS_TEAM_DOMAIN` e `CF_ACCESS_AUD`. Na Vercel, sem eles o app responde 503 e não mostra nada.
4. **Variáveis de ambiente** na Vercel (marque as secretas como *Sensitive*):
   - `SECRETS_KEY`: `openssl rand -base64 32` (criptografa as credenciais da Pluggy no banco)
   - `CRON_SECRET`: `openssl rand -hex 32` (protege a sincronização diária)
   - `ADMIN_EMAILS`: o seu e-mail
   - `AI_PROVIDER=groq` e `GROQ_API_KEY` (ou `off`; o Ollama só existe no PC)
   - opcionais: `SMTP_*` e `APP_URL` para e-mails, `AI_PRIVATE=1`, `CF_API_TOKEN` e `CF_ACCOUNT_ID`/`CF_ACCESS_APP_ID`/`CF_ACCESS_POLICY_ID` (libera no Access sozinho quem você convida; sem eles, adicione o e-mail na política do Cloudflare à mão)
5. **Deploy**. Abra o site, entre pelo Cloudflare Access e cadastre as credenciais da Pluggy em **Minha conta** (ficam criptografadas no banco). O `vercel.json` já agenda a sincronização diária (`/api/cron/sync`); ajuste a região e o horário se quiser.

Guias: [Pluggy](docs/pluggy.md) e [Groq](docs/groq.md). A lista completa de variáveis está em [`.env.example`](.env.example).

### Notificações no celular

Em **Minha conta**, "Ativar notificações neste aparelho". Precisa de https e, no iPhone, do app instalado na tela inicial. As chaves VAPID são geradas sozinhas na primeira vez e guardadas no banco (a privada criptografada com `SECRETS_KEY`).

## Segurança

- **Nunca** publique este app sem autenticação: ele mostra todo o seu histórico financeiro. Em casa, use rede privada; na nuvem, Cloudflare Access (ou outra camada equivalente).
- Nunca commite `.env.local` nem a pasta `data/`: ambos já estão no `.gitignore`.
- **Cópia por e-mail** (desligada; cada pessoa liga em Minha conta, precisa de `SMTP_*` e da senha própria): uma vez por semana o app manda para a própria pessoa um anexo com os dados trancados pela chave dela. Passa pelo seu provedor de e-mail e fica na caixa dela; só abre com a senha ou o código de recuperação, então use uma senha forte.
- Se uma chave vazar (Pluggy, Groq, SMTP, banco), gere outra no painel do serviço e atualize as variáveis.
- Antes de abrir um PR ou issue, confira que não há dados reais em prints ou logs.
- **Várias pessoas na mesma instalação (nuvem).** Por padrão os dados ficam criptografados no Postgres com a `SECRETS_KEY`, que o administrador do servidor possui: isso protege contra vazamento do banco, **não contra o administrador**. Quem quiser que nem o administrador abra os dados cria uma **senha própria** em "Proteção dos dados" (obrigatória para quem for convidado depois). A chave de dados é aleatória, fica embrulhada pela senha e por um código de recuperação, e volta no cookie do aparelho; o servidor só a usa durante cada pedido. Limites: o servidor (e quem publica o código dele) vê os dados em memória enquanto a pessoa usa o app, a IA vê o que for perguntado a ela, e o sync diário e os avisos do servidor não rodam para dados protegidos (atualizam ao abrir o app). Garantia total: cada pessoa roda a própria instalação.

## Estrutura

```
app/              páginas (App Router) e rotas de API (/api/sync, /api/chat, /api/cron/sync, ...)
components/       componentes de interface
lib/pluggy.ts     cliente da Pluggy e credenciais de cada usuário
lib/sync.ts       busca items, contas, transações, faturas, investimentos e empréstimos
lib/store.ts      persistência (arquivos em data/ no PC, Postgres na nuvem)
lib/kv.ts         acesso ao banco: criptografia, compactação e leitura que só baixa o que mudou
lib/derived.ts    contas prontas (menu e widget) que valem até algum dado mudar
lib/analytics.ts  cálculos de patrimônio, categorias e recorrentes
lib/ai*.ts        assistente (provedores e ferramentas)
proxy.ts          proteção por Cloudflare Access
```

Testes: `npm test` (cálculos em `lib/*.test.mjs`). Antes de um PR: `npm run typecheck && npm test && npm run build`.

## Contribuindo

Issues e PRs são bem-vindos; leia o [CONTRIBUTING.md](CONTRIBUTING.md). Mantenha o foco em privacidade: nada de telemetria, e nenhum dado financeiro real em testes, exemplos ou capturas de tela.

## Licença

[MIT](LICENSE).
