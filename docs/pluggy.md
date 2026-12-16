# Pluggy: conta, credenciais e conexão dos bancos

O app lê seus bancos pelo Open Finance através da [Pluggy](https://pluggy.ai). Você precisa de três coisas: uma conta, um **Client ID + Client Secret** e os **IDs dos items** (as conexões com cada banco).

> A interface da Pluggy muda de vez em quando. Se um nome de menu for diferente, procure pelo equivalente e consulte a [documentação oficial](https://docs.pluggy.ai/docs/get-your-api-keys).

## 1. Criar a conta e a aplicação

1. Entre em [pluggy.ai](https://pluggy.ai), crie uma conta e abra o **Dashboard**.
2. Vá em **Aplicações** e crie uma aplicação (o nome é livre, por exemplo "financas").
3. Copie o **Client ID** (fica na página da aplicação) e o **Client Secret**.
   - O Client Secret costuma ser mostrado **uma vez só**. Guarde num gerenciador de senhas.
   - Nunca coloque o secret no navegador, em print ou no git.

## 2. Testar com dados de demonstração (sem banco real)

Para ver o app funcionando antes de ligar contas reais, use o **modo demo/sandbox** da Pluggy:

1. No Dashboard, abra a sua aplicação e crie um **item de demonstração** (no [Pluggy Connect](https://docs.pluggy.ai/docs/create-your-first-item) escolha o conector de teste/sandbox e use as credenciais de exemplo que a própria tela mostra).
2. Copie o **ID do item** gerado (um UUID, aparece no topo da tela do item).
3. No `.env.local`:

   ```env
   PLUGGY_CLIENT_ID=seu-client-id
   PLUGGY_CLIENT_SECRET=seu-client-secret
   PLUGGY_ITEM_IDS=id-do-item-demo
   ```

4. `npm run dev`, abra http://localhost:3333 e clique em **Sincronizar**. Os dados de demonstração aparecem nas telas.

Dica: com o modo **Esconder valores** (Shift+H) você pode mostrar o app em público sem expor nada.

## 3. Conectar suas contas reais (MeuPluggy)

O caminho mais simples para uso pessoal é o **[MeuPluggy](https://meu.pluggy.ai)**, que usa o Open Finance para conectar os seus bancos:

1. Crie a conta em [meu.pluggy.ai](https://meu.pluggy.ai) e conecte cada banco (você autoriza no app/site do próprio banco).
2. No Dashboard da Pluggy, o MeuPluggy aparece na lista de conectores. Siga o passo descrito no [repositório do MeuPluggy](https://github.com/pluggyai/meu-pluggy) para criar uma **aplicação de desenvolvimento** ligada à sua conta. Ela entrega um Client ID e um Client Secret que enxergam as suas conexões.
3. Cada banco conectado vira um **item**. Copie o ID de cada um.
4. Coloque todos em `PLUGGY_ITEM_IDS`, separados por vírgula:

   ```env
   PLUGGY_ITEM_IDS=id-do-banco-1,id-do-banco-2
   ```

Observações:

- No MeuPluggy os dados atualizam **uma vez por dia**; o app mostra até quando vão os dados de cada banco. Pedir atualização manual (`PATCH /items/{id}`) é recusado nesse modo.
- O consentimento do Open Finance expira e precisa ser renovado no banco/MeuPluggy de tempos em tempos. Se um banco parar de sincronizar, comece por aí.

## 4. Onde colocar as credenciais

| Onde roda | Como |
|---|---|
| No seu PC | `.env.local` com `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS` |
| Na nuvem (Vercel) | Tela **Minha conta** do app: as credenciais ficam criptografadas no banco com a `SECRETS_KEY`. O administrador (`ADMIN_EMAILS`) também pode usar as variáveis de ambiente. |

## Problemas comuns

- **"Cadastre suas credenciais da Pluggy em Minha conta"**: faltam as credenciais para o usuário atual.
- **Erro de autenticação ao salvar**: Client ID ou Secret errados, ou da aplicação errada.
- **Sincroniza mas vem vazio**: o ID do item não pertence à aplicação das credenciais usadas.
- **Dados antigos**: veja a observação do MeuPluggy acima.
