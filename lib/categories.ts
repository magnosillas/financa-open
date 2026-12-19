import type { Snapshot, Transaction } from "./types";

/** Ícones que uma categoria pode usar; o desenho fica em components/CategoryIcon. */
export const ICONS = [
  "cart", "utensils", "car", "home", "heart", "bag", "sparkles", "ticket", "book", "paw", "scissors", "receipt",
  "transfer", "wallet", "repeat", "circle", "gift", "baby", "briefcase", "dumbbell", "plane", "wrench", "music", "coffee",
] as const;
export type IconName = (typeof ICONS)[number];
export type Group = { id: string; name: string; icon: IconName; color: string; custom?: boolean };

export const GROUPS: Group[] = [
  { id: "mercado", name: "Mercado", icon: "cart", color: "#3fa866" },
  { id: "restaurantes", name: "Restaurantes e delivery", icon: "utensils", color: "#ee7a35" },
  { id: "transporte", name: "Transporte", icon: "car", color: "#d9a21b" },
  { id: "moradia", name: "Moradia e contas", icon: "home", color: "#3f8ee6" },
  { id: "saude", name: "Saúde e farmácia", icon: "heart", color: "#e64f70" },
  { id: "compras", name: "Compras", icon: "bag", color: "#9b62e8" },
  { id: "assinaturas", name: "Assinaturas e digitais", icon: "sparkles", color: "#5a6df2" },
  { id: "lazer", name: "Lazer e viagens", icon: "ticket", color: "#d455b8" },
  { id: "educacao", name: "Educação", icon: "book", color: "#22a39d" },
  { id: "pets", name: "Pets", icon: "paw", color: "#a8744a" },
  { id: "cuidados", name: "Cuidados pessoais", icon: "scissors", color: "#e0829f" },
  { id: "impostos", name: "Tarifas, juros e impostos", icon: "receipt", color: "#7f8aa3" },
  { id: "transferencias", name: "Transferências", icon: "transfer", color: "#4aa9c9" },
  { id: "renda", name: "Renda", icon: "wallet", color: "#27b36a" },
  { id: "interno", name: "Entre minhas contas", icon: "repeat", color: "#7a7a80" },
  { id: "outros", name: "Outros", icon: "circle", color: "#95959c" },
];

/** Todas as categorias da Pluggy, pelo nome que ela manda. */
const PLUGGY: Record<string, string[]> = {
  mercado: ["Groceries"],
  restaurantes: ["Food and drinks", "Eating out", "Food delivery"],
  transporte: [
    "Transportation", "Taxi and ride-hailing", "Public transportation", "Car rental", "Bicycle", "Automotive", "Gas stations", "Parking",
    "Tolls and in vehicle payment", "Vehicle ownership taxes and fees", "Vehicle maintenance", "Traffic tickets", "Vehicle insurance", "Vehicle financing",
  ],
  moradia: [
    "Housing", "Rent", "Utilities", "Water", "Electricity", "Gas", "Urban land and building tax", "Telecommunications", "Internet", "Mobile", "TV",
    "Home insurance", "Real estate financing",
  ],
  saude: [
    "Healthcare", "Dentist", "Pharmacy", "Optometry", "Hospital clinics and labs", "Health insurance", "Wellness and fitness",
    "Gyms and fitness centers", "Sports practice",
  ],
  compras: ["Shopping", "Online shopping", "Electronics", "Clothing", "Kids and toys", "Bookstore", "Sports goods", "Office supplies", "Houseware"],
  assinaturas: ["Digital services", "Video streaming", "Music streaming"],
  lazer: [
    "Leisure", "Tickets", "Stadiums and arenas", "Landmarks and museums", "Cinema, theater and concerts", "Gaming", "Travel", "Airport and airlines",
    "Accomodation", "Mileage programs", "Bus tickets", "Gambling", "Lottery", "Online bet",
  ],
  educacao: ["Education", "Online Courses", "University", "School", "Kindergarten", "Student loan"],
  pets: ["Pet supplies and vet"],
  cuidados: ["Wellness"],
  impostos: [
    "Taxes", "Income taxes", "Taxes on investments", "Tax on financial operations", "Bank fees", "Account fees", "Wire transfer fees and ATM fees",
    "Credit card fees", "Loans and financing", "Late payment and overdraft costs", "Interests charged", "Financing", "Loans", "Legal obligations",
  ],
  transferencias: [
    "Transfers", "Transfer - Bank Slip", "Transfer - Cash", "Transfer - Check", "Transfer - DOC", "Transfer - Foreign Exchange", "Transfer - PIX",
    "Transfer - TED", "Third party transfers", "Third party transfer - Bank Slip", "Third party transfer - Debit Card", "Third party transfer - DOC",
    "Third party transfer - PIX", "Third party transfer - TED", "Alimony",
  ],
  renda: [
    "Income", "Salary", "Retirement", "Entrepreneurial activities", "Government aid", "Non-recurring income", "Proceeds interests and dividends", "Cashback",
  ],
  interno: [
    "Same person transfer", "Same person transfer - CASH", "Same person transfer - PIX", "Same person transfer - TED", "Transfer - Internal",
    "Credit card payment", "Investments", "Automatic investment", "Fixed income", "Mutual funds", "Variable income", "Margin", "Pension",
  ],
  outros: ["Other", "Services", "Donations", "Insurance", "Life insurance", "Blocked balances"],
};
export const PLUGGY_GROUP: Record<string, string> = Object.fromEntries(
  Object.entries(PLUGGY).flatMap(([group, names]) => names.map((n) => [n, group])),
);

/** Categorias vagas demais: aqui o nome do estabelecimento diz mais que a Pluggy. */
const VAGUE = new Set(["Services", "Shopping", "Other", "Food and drinks", "Digital services", "Transfers", "Transfer - PIX", "Third party transfers", "Third party transfer - PIX"]);

/**
 * Palavras por grupo, editáveis em Regras (data/keywords.json). Valem inteiras; com * no fim, valem como começo
 * de palavra. A expressão mais longa vence: "99 food" antes de "99".
 */
export type Words = Record<string, string[]>;

const plain = (v: string) => ` ${v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

export function findWord(name: string, words: Words): { group: string; word: string } | undefined {
  const text = plain(name);
  return Object.entries(words)
    .flatMap(([group, list]) => list.map((word) => ({ group, word })))
    .filter(({ word }) => plain(word).trim() && text.includes(word.endsWith("*") ? plain(word).trimEnd() : plain(word)))
    .sort((x, y) => y.word.length - x.word.length)[0];
}

const INTERNAL_RE =
  /same person transfer|transfer - internal|transfer[eê]ncia interna|credit card payment|pagamento de fatura|pagamento recebido|fatura paga|d[eé]bito autom[aá]tico (fatura|total)|automatic investment|^investments$|fixed income|mutual funds|aplica[cç][aã]o|resgate|dinheiro (reservado|retirado)/i;

/** Escolha do usuário guardada como "g:<grupo>", para não confundir com os nomes da Pluggy. */
export const pick = (group: string) => `g:${group}`;
const fromCategory = (c: string | null | undefined) => (c?.startsWith("g:") ? c.slice(2) : (PLUGGY_GROUP[c ?? ""] ?? "outros"));

/**
 * Movimentos que só trocam dinheiro de lugar (pagar fatura, transferir pra
 * si mesmo, aplicar/resgatar investimento). Não contam como gasto nem renda,
 * senão a fatura do cartão é contada duas vezes.
 */
export function isInternal(t: Transaction): boolean {
  // Categoria escolhida pelo usuário decide sozinha, sem olhar a descrição.
  if (t.bankCategory !== undefined) return fromCategory(t.category) === "interno";
  if (t.unpairedWhy) return false;
  if (t.internalWhy || t.operationType === "PAGAMENTO_FATURA") return true;
  return fromCategory(t.category) === "interno" || INTERNAL_RE.test(t.description ?? "");
}

/** O usuário escolheu Renda para o lançamento: vale mais que as regras automáticas de fatura e estorno. */
export const isChosenIncome = (t: Transaction): boolean => t.bankCategory !== undefined && !t.learned && fromCategory(t.category) === "renda";

export const isVague = (t: Transaction) => !t.category || VAGUE.has(t.category);

/**
 * Grupo da transação: escolha do usuário, depois as palavras (se a Pluggy foi vaga), depois a Pluggy.
 * sure: false quando só restou a categoria vaga do banco.
 */
export function classify(t: Transaction, words: Words): { group: string; why: string; sure: boolean } {
  if (t.bankCategory !== undefined) return { group: fromCategory(t.category), why: "você escolheu", sure: true };
  if (t.unpairedWhy) return { group: "renda", why: t.unpairedWhy, sure: true };
  if (isInternal(t)) return { group: "interno", why: t.internalWhy ?? "só muda dinheiro de lugar", sure: true };
  const vague = isVague(t);
  const purchase = t.type === "DEBIT" || !!t.creditCardMetadata;
  const found = purchase && vague ? findWord(t.merchant?.name || t.description || "", words) : undefined;
  if (found) return { group: found.group, why: `tem a palavra "${found.word.replace("*", "")}"`, sure: true };
  return { group: fromCategory(t.category), why: t.category ? "categoria do banco" : "o banco não disse a categoria", sure: !vague };
}

/** O grupo já decidido na leitura dos dados (assignGroups). */
export const groupId = (t: Transaction): string => t.group ?? classify(t, {}).group;

export function groupInfo(s: Pick<Snapshot, "groups">, id: string): Group {
  const all = s.groups ?? GROUPS;
  return all.find((g) => g.id === id) ?? GROUPS[GROUPS.length - 1];
}
export const groupOf = (s: Pick<Snapshot, "groups">, t: Transaction) => groupInfo(s, groupId(t));
