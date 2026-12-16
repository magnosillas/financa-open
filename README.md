# minhas finanças

App pessoal de controle financeiro (estilo Pierre) usando a **Pluggy** (Open Finance).
Roda no seu PC, lê as contas que você já conectou no dashboard da Pluggy e mostra
visão geral, transações, cartões/faturas, investimentos, empréstimos e um assistente com IA.

## Como a conexão com a Pluggy funciona

```
Seu app (servidor)                         Pluggy                        Bancos
──────────────────                         ──────                        ──────
CLIENT_ID + CLIENT_SECRET ──POST /auth──▶  devolve apiKey (vale 2h)
apiKey no header X-API-KEY ─────────────▶  /items/{id}         ◀── Open Finance ── Banco A
                                           /accounts?itemId=               (via MeuPluggy) Banco B
                                           /v2/transactions?accountId=
                                           /bills?accountId=   (faturas do cartão)
                                           /investments?itemId=
                                           /loans?itemId=
```

- **Item** = uma conexão com uma instituição. Cada banco conectado via MeuPluggy é um item.
  O ID de cada um aparece no topo da tela do item no dashboard.
- **Account** = conta corrente (`BANK`) ou cartão (`CREDIT`) dentro do item.
- **Transaction** = movimentação da conta. `type: DEBIT` é saída, `CREDIT` é entrada.
  Vem paginado por cursor (`/v2/transactions`); o SDK (`fetchAllTransactions`) já percorre tudo.
- **Connect Token / widget**: só é necessário para conectar contas *novas* pelo app
  (o token vale 30 min e pode ir pro navegador). Como seus items já existem, o app busca
  direto pelo ID e não precisa do widget agora.
- **Webhooks**: a Pluggy avisa quando um item atualiza ou chegam transações novas
  (`item/updated`, `transactions/created`...). Exigem uma URL pública (não funciona em
  localhost). Por enquanto o app usa o botão **Sincronizar**.
- **Frescor dos dados**: a conexão do Meu Pluggy renova uma vez por dia e recusa `PATCH /items/{id}`
  (`MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED`). O app mostra até quando vão os dados de cada banco.

O segredo (`CLIENT_SECRET`) só é usado no servidor do Next.js e nunca vai para o navegador.

## Rodando

Precisa do **Node.js 22.23+ ou 24.22+** (exigência do `pluggy-sdk`). Veja com `node -v`.

```bash
npm install
copy .env.example .env.local   # no Windows (ou: cp .env.example .env.local)
```

Abra o `.env.local` e preencha:

- `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`: Dashboard da Pluggy → Aplicações → sua aplicação.
- `PLUGGY_ITEM_IDS`: já vem com os dois IDs dos seus items.
- `ANTHROPIC_API_KEY` (opcional): só se quiser usar o Claude no lugar da IA local.

Depois:

```bash
npm run dev
```

Abra http://localhost:3333 e clique em **Sincronizar**. Os dados ficam salvos em
`data/snapshot.json` (só no seu PC).

## IA na nuvem (Groq)

Para o assistente funcionar no site (Vercel) sem depender do PC: crie uma chave em console.groq.com/keys e defina `AI_PROVIDER=groq` e `GROQ_API_KEY` (marque Sensitive). `GROQ_MODEL` (opcional: o app escolhe sozinho um modelo que a sua chave enxerga se esse não existir) troca o modelo (padrão `llama-3.3-70b-versatile`; confira no console quais modelos o plano grátis ainda oferece).

O que sai do app: a cada pergunta, um resumo pequeno (saldos, faturas, totais por mês e categoria) mais o texto que você digita. Para detalhes, a IA chama ferramentas do app (`buscar_transacoes`, `resumo_do_mes`, `faturas`, em `lib/aiTools.ts`) e só o que elas devolvem (até 40 transações por consulta, com nome do estabelecimento e final do cartão) sai também. Pelos termos da Groq, isso não é usado para treinar modelos, mas passa por uma empresa a mais. Nunca vão as credenciais da Pluggy. Para mandar só totais e categorias (sem ferramentas, sem transações, nomes ou números), defina `AI_PRIVATE=1`. Sem streaming: a resposta aparece inteira.

A tela do assistente mostra o uso do plano grátis (pedidos do dia e tokens do minuto), lido dos cabeçalhos que a Groq devolve a cada resposta.

## IA local (Ollama)

O assistente usa por padrão um modelo local: é grátis e os dados não saem do PC.

1. Instale o [Ollama](https://ollama.com) e deixe aberto.
2. Rode `ollama pull qwen3:4b`.

No `.env.local`: `AI_PROVIDER` (`ollama` ou `anthropic`), `OLLAMA_URL` e `OLLAMA_MODEL`.
Reinicie o app depois de mudar. Modelos pequenos erram contas: os totais vêm prontos do app,
mas confira valores importantes nas outras telas.

## Telas

**Só meus gastos / Todos**, no topo, tira ou inclui as compras dos cartões de outras pessoas (o dono de
cada cartão é definido em Faturas). Em Transações, clique na transação para ver os detalhes, trocar a categoria ou criar uma nova (salva em `data/categories.json`); regras ficam em
`data/rules.json`. O app sincroniza ao abrir, se os dados tiverem mais de 3h, e a cada 6h ligado.

O mês escolhido no topo vale para todas as telas. **Esconder valores** (Shift+H) liga o modo
demonstração: valores, nomes e números de conta são mascarados no servidor.

- **Visão geral**: patrimônio líquido, saldo, investido, dívidas, gastos do mês vs mês
  anterior, gastos por categoria, entradas × saídas de 6 meses, onde mais gastou e
  gastos recorrentes (assinaturas).
- **Transações**: por dia, com busca e filtros de categoria, cartão, conta e tipo; mostra parcelas e pendentes.
- **Faturas**: fatura pelo mês de vencimento, com a conta do banco (anterior, pagamentos, compras,
  encargos, estornos), subtotal e apelido por cartão (salvo em `data/cards.json`) e próximos 6 meses.
- **Agenda**: próximos 60 dias de faturas, recorrentes e empréstimos.
- **Relatórios**: 12 meses de gastos por categoria e por cartão.
- **Dividir gastos entre pessoas** (em Regras e extratos): cada pessoa com seus cartões, em `data/people.json`. Desligado, ou com uma pessoa só,
  tudo conta como do usuário e o botão "Só meus gastos" some.
- **Regras e extratos**: importa faturas em OFX (pela tela ou da pasta `data/import/ofx`, salvas em `data/ofx.json`), pergunta de quem são
  as compras que o app não soube decidir, e guarda as lojas com dono fixo, para quando não há cartão (`data/owners.json`) e as palavras de cada categoria (`data/keywords.json`).
- **Orçamento**: limite mensal por categoria ou cartão (salvo em `data/budgets.json`).
- **Contas e cartões**: status das conexões, saldos, cofrinhos e limite utilizado.
- **Investimentos e dívidas**: posições de investimento e empréstimos com saldo devedor.
- **Assistente**: chat com IA (local por padrão) que lê um resumo dos seus dados ("quanto gastei com
  delivery?", "quais assinaturas eu pago?"). As conversas ficam salvas em `data/chats/`, só no seu PC.

Pagamento de fatura, transferência entre contas suas e aplicação/resgate são marcados como
"interna" e não entram como gasto/renda, para a fatura não ser contada duas vezes.

## Estrutura

```
lib/pluggy.ts     cliente da Pluggy (auth automática)
lib/sync.ts       busca items, contas, transações, faturas, investimentos e empréstimos
lib/store.ts      salva/lê data/snapshot.json
lib/categories.ts grupos de categoria, de onde cada categoria da Pluggy vai e busca pelas palavras de cada uma
lib/analytics.ts  cálculos (patrimônio, por categoria, recorrentes, tradução de categorias)
lib/context.ts    resumo em texto para o assistente
app/              páginas e rotas de API (/api/sync, /api/summary, /api/chat)
```

## Próximos passos possíveis

- Banco SQLite e histórico de saldos/patrimônio ao longo do tempo.
- Widget Pluggy Connect para adicionar outras contas pelo próprio app.
- Deploy (ex.: Vercel) com webhooks para atualizar sozinho, protegido por senha.

## No celular

O app fica em https://<seu-pc>.<sua-tailnet>.ts.net só para aparelhos na mesma conta do Tailscale (`tailscale serve --bg 3333`).
Para desligar: `tailscale serve reset`. Nunca use `tailscale funnel`, que deixa público.
O app roda a versão pronta: depois de mudar o código, rode `npm run build` e reinicie.

## Notificações no celular (push)

Em Minha conta, "Ativar notificações neste aparelho". Os avisos do cron diário (fatura vencendo, orçamento, conta fixa cobrando) chegam como notificação, além do e-mail. Precisa de https (a nuvem) e, no iPhone, do app instalado na tela inicial. As chaves VAPID são geradas sozinhas na primeira vez e guardadas no banco (a privada criptografada com `SECRETS_KEY`); para usar as suas, defina `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (e `VAPID_SUBJECT`, por padrão o `APP_URL`).

## Metas, exportar

Metas de economia em `/metas` (valor, prazo, cofrinho do banco ligado; o app calcula quanto guardar por mês a partir da sobra média). Relatórios tem "Exportar": planilha CSV (abre no Excel e Planilhas) e uma página para salvar em PDF.
