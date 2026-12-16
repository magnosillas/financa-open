const money = (v: string) => v.match(/R\$\s?[\d.]+(?:,\d{2})?/g)?.map((x) => x.replace(/\s/g, "")) ?? [];

/** Fica só com tópicos cujos valores existem nos fatos: modelo pequeno às vezes inventa número. */
export function checkedBullets(answer: string, facts: string): string[] {
  const known = new Set(money(facts));
  return answer
    .replace(/\*\*/g, "")
    .split("\n")
    .filter((l) => /^\s*([-*•]|\d+[.)])\s+\S/.test(l))
    .map((l) => l.replace(/^\s*([-*•]|\d+[.)])\s+/, "").trim())
    .filter((l) => money(l).every((v) => known.has(v)))
    .slice(0, 5);
}
