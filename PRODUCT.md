# Minhas Finanças

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Magno e as poucas pessoas que ele libera. Cada uma vê só os próprios dados e abre o app no celular (instalado como PWA) e no computador.

## Product Purpose

Juntar contas e cartões de vários bancos, via Open Finance (Pluggy), e responder rápido: quanto já gastei no mês, como o mês deve fechar, o que ainda vai cair e onde o dinheiro foi.

## Operating Context

Uso curto e frequente, muitas vezes no celular. Dados chegam dos bancos cerca de uma vez por dia. Há modo "Esconder valores" para abrir o app perto de outras pessoas, e tema claro e escuro.

## Capabilities and Constraints

Next.js e CSS próprio em `app/globals.css`, sem biblioteca de componentes. Gráficos com Recharts, ícones lucide. Dados bancários são sensíveis: QA visual só com dados fictícios, nunca com `data/` ou `.env`.

## Brand Commitments

Nome "Minhas Finanças" e o símbolo de três barras crescentes.

## Product Principles

- O número do mês aparece primeiro.
- Previsão é sempre explicada, nunca apresentada como certeza.
- Cor tem significado: categoria, entrada, saída, alerta. O resto é neutro.
- Valores escondidos não chegam ao navegador.
