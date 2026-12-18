# Como contribuir

Obrigado por querer melhorar o app. Ele guarda dados financeiros de verdade, então algumas regras valem mais do que em outros projetos.

## Antes de tudo
- **Nenhum dado real**: nem em testes, exemplos, prints, logs ou mensagens de commit. Use valores inventados (o modo demonstração, `Shift+H`, ajuda).
- **Sem telemetria** e sem serviço externo novo que receba dados do usuário. Se uma funcionalidade precisa de um, deixe desligada por padrão e documente o que é enviado (veja a tabela de fluxo de dados no README).
- **Nada de valores fixos** (nomes, cartões, lojas, bancos): regras gerais, com exceções em configuração editável ou variável de ambiente.
- Falha de segurança: não abra issue pública; use "Report a vulnerability" na aba Security do repositório.

## Rodando localmente
Precisa de Node 22.23+ ou 24.22+.

```bash
npm ci
cp .env.example .env.local   # preencha o bloco da Pluggy (ou use só o modo demonstração)
npm run dev                  # http://127.0.0.1:3333
```

## Antes de abrir o PR
```bash
npm run typecheck
npm test
npm run build
```
O CI roda os mesmos três comandos. Se mudou um cálculo (fatura, parcela, dono, transferência interna), adicione ou ajuste um teste em `lib/*.test.mjs`.

## Estilo
- TypeScript, App Router, textos da interface em português do Brasil.
- Lógica em `lib/` (testável, sem React); páginas em `app/`; componentes em `components/`.
- Todo acesso a dados de uma pessoa passa por `lib/kv.ts`, que isola por tenant. Não faça consulta SQL fora dele.
- PRs pequenos, com uma descrição do que muda e como testar.
