# Groq: IA do assistente na nuvem (plano grátis)

O assistente precisa de um modelo de IA. No PC você pode usar o Ollama (local). Na nuvem (Vercel) o Ollama não existe, e uma opção gratuita é a **[Groq](https://groq.com)**.

## 1. Criar a conta e a chave

1. Entre em [console.groq.com](https://console.groq.com) e crie a conta (o plano grátis não pede cartão).
2. Abra [API Keys](https://console.groq.com/keys) e clique em **Create API Key**.
3. Copie a chave (começa com `gsk_`). Ela só aparece uma vez. Não commite.

## 2. Configurar o app

No PC (`.env.local`):

```env
AI_PROVIDER=groq
GROQ_API_KEY=gsk_...
# opcional
# GROQ_MODEL=llama-3.3-70b-versatile
# AI_PRIVATE=1
```

Na Vercel: **Settings > Environment Variables**, as mesmas variáveis, com `GROQ_API_KEY` marcada como *Sensitive*. Faça um novo deploy para valer.

Se o `GROQ_MODEL` não existir para a sua chave, o app escolhe sozinho um modelo disponível. Para ver quais a sua conta enxerga, olhe a lista de modelos no console.

## 3. O que sai do app

A cada pergunta vão: um resumo pequeno (saldos, faturas, totais por mês e categoria), o texto que você digitou e o que as ferramentas do assistente devolverem (até 40 transações por consulta, com nome do estabelecimento e final do cartão). As credenciais da Pluggy nunca saem.

Para mandar **só totais e categorias** (sem transações, nomes ou números), use `AI_PRIVATE=1`.

## 4. Limites do plano grátis

Os limites são por modelo e por organização, e **mudam com o tempo**. Confira os valores atuais do seu plano em [console.groq.com/settings/limits](https://console.groq.com/settings/limits) (menu Settings > Limits, precisa estar logado) e na [documentação de rate limits](https://console.groq.com/docs/rate-limits). Eles são expressos em:

- **RPM / RPD**: pedidos por minuto / por dia
- **TPM / TPD**: tokens por minuto / por dia

Ao passar de um limite a Groq responde `429`. O app espera sozinho quando é o limite por minuto e avisa na tela; a tela do assistente mostra o uso lido dos cabeçalhos que a Groq devolve a cada resposta. O limite que costuma apertar primeiro é o de tokens por minuto (perguntas longas com muitas transações).

Dicas para gastar menos: use `AI_PRIVATE=1`, faça perguntas objetivas e prefira um modelo menor no `GROQ_MODEL` se bater no limite.

## Problemas comuns

- **Erro 401**: chave errada ou revogada.
- **Erro 429**: limite do plano; espere ou troque de modelo.
- **Assistente "desligado"**: confira `AI_PROVIDER` e faça redeploy depois de mudar variáveis na Vercel.
