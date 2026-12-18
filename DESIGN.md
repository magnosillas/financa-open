---
name: Minhas Finanças
description: Um extrato calmo e exato, com cor só onde ela informa.
colors:
  dark-bg: "#141415"
  dark-panel: "#1a1a1c"
  dark-raised: "#252527"
  dark-line: "#2f2f32"
  dark-text: "#ededed"
  dark-muted: "#a1a1a6"
  dark-accent: "#6b9dfc"
  light-bg: "#f6f6f7"
  light-panel: "#ffffff"
  light-raised: "#ededef"
  light-line: "#e0e0e3"
  light-text: "#171717"
  light-muted: "#5c5c62"
  light-accent: "#1f57c3"
typography:
  display:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontWeight: 600
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "14.5px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "8px"
  card: "12px"
  hero: "16px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "36px"
---

# Minhas Finanças: design

Os tokens valem como estão no topo de `app/globals.css`.

## Direção

- **Produto:** mostra para onde vai o dinheiro do mês, somando vários bancos.
- **Caráter:** calmo, exato, direto.
- **Mundo:** extrato e papel de conferência: superfícies cinza, números alinhados.
- **Momento:** a pista do mês no destaque (já gasto, o que vem, onde o mês passado terminou) e os gráficos por categoria.
- **Assinatura:** a pista do mês. Ela não se repete como enfeite em outro lugar.

## Cor

- Superfícies e texto são cinzas neutros. Nada de roxo, degradê ou brilho.
- Azul é o único destaque: ação principal, seleção, progresso.
- Verde é entrada ou bom, vermelho é saída ou erro, âmbar é atenção.
- As cores de categoria (`lib/categories.ts`) são dados, não decoração.

## Tipografia e forma

- Bricolage nos títulos e valores grandes, Figtree no resto. Pesos 400 a 600.
- Valores sempre com algarismos tabulares.
- Raios: 8 em controles, 12 em cartões, 16 no destaque e na gaveta. Pílula só em etiqueta e barra.
- Ícones lucide, sem emoji.

## Movimento

Curto e só para explicar: abrir gaveta, toast, pressionar botão. Respeitar `prefers-reduced-motion`.
