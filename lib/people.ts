import { ME } from "./analytics";
import type { Owners } from "./owners";
import type { Cards } from "./types";

/**
 * Quem usa as contas, em data/people.json. Em owners.json as pessoas aparecem pelo id, então trocar o nome não
 * mexe nas compras. No resto do app a pessoa marcada como "sou eu" se chama sempre ME, seja qual for o nome dela.
 */
export type Person = { id: string; name: string; me?: boolean; cards: string[] };
export type People = { split: boolean; people: Person[] };

export const ALONE: People = { split: false, people: [{ id: "eu", name: ME, me: true, cards: [] }] };

/** Só divide quem ligou a opção e tem mais de uma pessoa. */
export const isSplit = (p: People) => p.split && p.people.length > 1;
export const label = (p: Person) => (p.me ? ME : p.name);

/** Os cartões com o dono de cada um. Sem divisão, ou sem pessoa, o cartão é do usuário. */
export function withOwners(p: People, cards: Cards): Cards {
  const all: Cards = Object.fromEntries(Object.entries(cards).map(([k, c]) => [k, { name: c.name }]));
  if (isSplit(p)) for (const who of p.people) for (const n of who.cards) all[n] = { ...all[n], owner: label(who) };
  return all;
}

const mapOwners = (o: Owners, find: (v: string) => string | undefined): Owners => ({
  overrides: Object.fromEntries(Object.entries(o.overrides).flatMap(([k, v]) => { const x = find(v); return x ? [[k, x]] : []; })),
  rules: o.rules.flatMap((r) => { const x = find(r.owner); return x ? [{ ...r, owner: x }] : []; }),
});
/** Marcações de quem foi apagado somem: a compra volta para a regra normal. */
export const ownersIn = (p: People, o: Owners) => mapOwners(o, (id) => { const who = p.people.find((x) => x.id === id); return who && label(who); });
export const ownersOut = (p: People, o: Owners) => mapOwners(o, (name) => {
  const who = p.people.find((x) => label(x) === name);
  if (!who) throw new Error("Pessoa não cadastrada.");
  return who.id;
});

/** Confere antes de gravar: uma só é o usuário, nomes sem repetir, cada cartão com uma pessoa. */
export function checkPeople(p: People): People {
  const names = p.people.map((x) => x.name.toLowerCase());
  if (p.people.filter((x) => x.me).length !== 1 || names.some((n) => !n) || new Set(names).size !== names.length) throw new Error("Nome vazio ou repetido.");
  if (p.people.some((x) => !x.me && x.name.toLowerCase() === ME.toLowerCase())) throw new Error(`"${ME}" é o nome de quem usa o app.`);
  const cards = p.people.flatMap((x) => x.cards);
  if (new Set(cards).size !== cards.length) throw new Error("Cartão com duas pessoas.");
  return p;
}
