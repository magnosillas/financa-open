# Pluggy: conta, credenciais e conexão dos bancos

O app lê seus bancos pelo Open Finance através da [Pluggy](https://pluggy.ai). No fim deste guia você terá o **Client ID** e o **Client Secret** para colocar no app. Os **bancos são conectados dentro do app**, pelo botão **Conectar banco** (veja o último passo).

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

> Não precisa conectar nada aqui no painel da Pluggy: a conexão com os bancos é feita no app (passo 6). O ambiente de desenvolvimento fica marcado como "Conexões e dados daqui não vão para produção". Para uso pessoal, isso é o suficiente: o app só lê as suas contas.

## 4. Pegar o Client ID e o Client Secret

1. No menu lateral, abra **Aplicações**. Na lista **Aplicações de Desenvolvimento**, clique na **engrenagem** (configurações) do *Pluggy Demo App*.

   ![Lista de aplicações com a engrenagem do Pluggy Demo App destacada](img/pluggy-07-aplicacoes.png)

2. Na seção **Credenciais**:
   - copie o **Client ID** (botão de copiar ao lado);
   - o **Client Secret** vem escondido e só é mostrado **uma vez**, quando é gerado. Clique em **Gerar novo secret**, copie o valor na hora e guarde num gerenciador de senhas.

   ![Seção Credenciais com o Client ID e o botão Gerar novo secret destacados](img/pluggy-08-credenciais.png)

   Ao gerar um novo secret, a própria Pluggy oferece manter o anterior valendo por 24 horas ou desativá-lo na hora. Se o secret vazar, gere outro e **desmarque** a opção de manter o anterior.

## 5. Colocar as credenciais no app

| Onde roda | Como |
|---|---|
| Na nuvem (Vercel) | Tela **Minha conta** > **Credenciais da Pluggy**: Client ID e Client Secret. Ficam criptografados no banco com a `SECRETS_KEY`. |
| No seu PC | Mesma tela **Minha conta**, ou `.env.local` com `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`. |

Ao salvar, o app confere com a Pluggy se as credenciais valem.

## 6. Conectar os bancos (no app)

Ainda em **Minha conta**, a seção **Bancos conectados** aparece depois que as credenciais são salvas:

1. Clique em **Conectar banco**. Abre a janela da Pluggy.
2. Escolha **MeuPluggy** para suas **contas reais** (você entra no [MeuPluggy](https://meu.pluggy.ai), escolhe o banco e autoriza no app/site do próprio banco). Repita para cada banco (Nubank, Mercado Pago, Inter, etc.). O **Sandbox** é um banco de mentira, para testes; ele só aparece se você definir `PLUGGY_SANDBOX=1`.
3. Ao terminar, o app guarda o banco sozinho, **sem copiar ID nenhum**. Clique em **Sincronizar**.

Na mesma lista você vê o estado de cada banco, **Reconecta** um que caiu (o consentimento do Open Finance expira de tempos em tempos) e **Remove** os que não quer mais (isso só tira do app; a conexão continua na Pluggy).

Quem já tinha `PLUGGY_ITEM_IDS` no `.env.local` não perde nada: esses bancos aparecem na lista. Também dá para adicionar um banco que já existe pelo ID em "Já tenho o ID de um banco (avançado)".

Observações sobre o MeuPluggy:

- Os dados atualizam **uma vez por dia**; o app mostra até quando vão os dados de cada banco.
- Se um banco parar de sincronizar, use **Reconectar**.

Dica: com **Esconder valores** (Shift+H) você mostra o app em público sem expor nada.

## Problemas comuns

- **"Cadastre suas credenciais da Pluggy em Minha conta"**: faltam as credenciais para o usuário atual.
- **"Conecte ao menos um banco"**: nenhum banco conectado; use **Conectar banco** em Minha conta.
- **Erro de autenticação ao salvar**: Client ID ou Secret errados, ou de outra aplicação. Se gerou um novo secret e desativou o anterior, atualize no app.
- **"Não consegui abrir a conexão"**: o app não conseguiu gerar o token do widget; confira as credenciais.
- **Banco "Precisa reconectar"**: clique em **Reconectar** e refaça a autorização no banco.
- **Dados antigos**: veja as observações do MeuPluggy no passo 6.
