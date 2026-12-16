# Pluggy: conta, credenciais e conexão dos bancos

O app lê seus bancos pelo Open Finance através da [Pluggy](https://pluggy.ai). No fim deste guia você terá três coisas para colocar no app: **Client ID**, **Client Secret** e o **ID de cada item** (cada banco conectado é um item).

> Os prints são do dashboard da Pluggy em dezembro de 2026. A interface pode mudar; se um nome de botão for diferente, procure o equivalente. Referência oficial: [docs.pluggy.ai](https://docs.pluggy.ai/docs/get-your-api-keys).
> Nos prints, o Client ID e os dados pessoais foram borrados. **Nunca publique o seu Client ID/Secret nem prints com eles.**

## 1. Criar a conta

1. Em [pluggy.ai](https://pluggy.ai), clique em **Teste grátis** (canto superior direito).

   ![Site da Pluggy com o botão Teste grátis destacado](img/pluggy-01-site.png)

2. Na tela de login, clique em **Registrar** (ou entre com Google/GitHub) e conclua o cadastro. Confirme o e-mail se a Pluggy pedir.

   ![Tela de login da Pluggy com o link Registrar destacado](img/pluggy-02-registrar.png)

## 2. Criar a organização (time)

Na primeira entrada o dashboard pede o **Nome do time**. Pode ser qualquer nome (ex.: o seu nome ou "financas"), e dá para mudar depois. Não precisa convidar ninguém. Clique em **Começar**.

![Tela de boas-vindas pedindo o nome do time, com o campo e o botão Começar destacados](img/pluggy-03-nome-do-time.png)

## 3. Criar o ambiente demo

Em seguida o dashboard faz algumas perguntas ("Conte-nos sobre você"). Você pode respondê-las (uso pessoal) ou, mais rápido, clicar em **Ou experimente uma conexão demo** no topo. Isso cria o **Pluggy Demo App**, um ambiente de desenvolvimento onde você conecta contas.

![Tela de onboarding com o botão Ou experimente uma conexão demo destacado](img/pluggy-04-conexao-demo.png)

> O ambiente de desenvolvimento fica marcado como "Conexões e dados daqui não vão para produção". Para uso pessoal, isso é o suficiente: o app só lê as suas contas.

## 4. Conectar os bancos

1. Na tela do **Demo**, clique em **Conectar Conta**.

   ![Tela Demo com o botão Conectar Conta destacado](img/pluggy-05-conectar-conta.png)

2. Escolha a instituição:
   - **MeuPluggy**: conecta as suas **contas reais** pelo Open Finance. Siga o fluxo na tela: você entra no [MeuPluggy](https://meu.pluggy.ai), escolhe o banco e autoriza no app/site do próprio banco. Repita **Conectar Conta** para cada banco (Nubank, Mercado Pago, Inter, etc.).
   - **Sandbox**: banco de mentira, com dados fictícios. Bom para testar o app sem expor nada real.

   ![Janela Selecione a instituição com MeuPluggy destacado, ao lado de Sandbox](img/pluggy-06-meupluggy.png)

3. Cada conexão vira um item em **Itens Conectados** (lista à esquerda do Demo). Clique no item para abrir os detalhes: o **ID do item** (um código no formato `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`) aparece no topo e pode ser copiado. Anote o ID de cada um.

Observações sobre o MeuPluggy:

- Os dados atualizam **uma vez por dia**; o app mostra até quando vão os dados de cada banco.
- O consentimento do Open Finance expira e precisa ser renovado no banco/MeuPluggy de tempos em tempos. Se um banco parar de sincronizar, comece por aí.

## 5. Pegar o Client ID e o Client Secret

1. No menu lateral, abra **Aplicações**. Na lista **Aplicações de Desenvolvimento**, clique na **engrenagem** (configurações) do *Pluggy Demo App*.

   ![Lista de aplicações com a engrenagem do Pluggy Demo App destacada](img/pluggy-07-aplicacoes.png)

2. Na seção **Credenciais**:
   - copie o **Client ID** (botão de copiar ao lado);
   - o **Client Secret** vem escondido e só é mostrado **uma vez**, quando é gerado. Clique em **Gerar novo secret**, copie o valor na hora e guarde num gerenciador de senhas.

   ![Seção Credenciais com o Client ID e o botão Gerar novo secret destacados](img/pluggy-08-credenciais.png)

   Ao gerar um novo secret, a própria Pluggy oferece manter o anterior valendo por 24 horas ou desativá-lo na hora. Se o secret vazar, gere outro e **desmarque** a opção de manter o anterior.

## 6. Colocar no app

O app **precisa do ID de cada item**: a API da Pluggy não tem uma chamada para listar as conexões de uma aplicação (só buscar um item pelo ID), então o app não consegue descobri-los sozinho. Sempre que conectar um banco novo, copie o ID dele e acrescente na lista.

| Onde roda | Como |
|---|---|
| No seu PC | `.env.local`: `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ITEM_IDS` (IDs separados por vírgula) |
| Na nuvem (Vercel) | Tela **Minha conta** do app: Client ID, Client Secret e os IDs dos itens. Ficam criptografados no banco com a `SECRETS_KEY`. |

```env
PLUGGY_CLIENT_ID=cole-o-client-id
PLUGGY_CLIENT_SECRET=cole-o-secret
PLUGGY_ITEM_IDS=id-do-nubank,id-do-mercado-pago
```

Depois: `npm run dev`, abra http://localhost:3333 e clique em **Sincronizar**.

Dica: com **Esconder valores** (Shift+H) você mostra o app em público sem expor nada.

## Problemas comuns

- **"Cadastre suas credenciais da Pluggy em Minha conta"**: faltam as credenciais para o usuário atual.
- **"Cadastre ao menos um item da Pluggy"**: falta o ID de pelo menos um item.
- **Erro de autenticação ao salvar**: Client ID ou Secret errados, ou de outra aplicação. Se gerou um novo secret e desativou o anterior, atualize no app.
- **Sincroniza mas vem vazio**: o ID do item não pertence à aplicação das credenciais usadas.
- **Um banco novo não aparece**: falta acrescentar o ID dele (passo 6).
- **Dados antigos**: veja as observações do MeuPluggy no passo 4.
