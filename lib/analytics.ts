import banks from "./banks.json" with { type: "json" };
import { groupInfo, groupId, isInternal } from "./categories";
import type { Account, Cards, Snapshot, Transaction } from "./types";

// Tradução das categorias mais comuns da Pluggy (vêm em inglês).
const PT: Record<string, string> = {
  Income: "Renda",
  Salary: "Salário",
  Retirement: "Aposentadoria",
  "Entrepreneurial activities": "Atividade empresarial",
  "Government aid": "Auxílio do governo",
  "Non-recurring income": "Renda eventual",
  Loans: "Empréstimos",
  "Late payment and overdraft costs": "Juros e cheque especial",
  "Interests charged": "Juros cobrados",
  Financing: "Financiamento",
  Investments: "Investimentos",
  "Automatic investment": "Aplicação automática",
  "Fixed income": "Renda fixa",
  "Mutual funds": "Fundos",
  Variable: "Renda variável",
  "Margin and futures": "Margem e futuros",
  Pension: "Previdência",
  "Same person transfer": "Transferência entre contas",
  "Transfer - PIX": "PIX",
  "Transfer - TED": "TED",
  "Transfer - Bank slip": "Boleto",
  "Transfer - Cash": "Dinheiro",
  "Transfer - Check": "Cheque",
  "Transfer - Foreign exchange": "Câmbio",
  "Transfer - Internal": "Transferência interna",
  "Credit card payment": "Pagamento de fatura",
  "Debt card": "Débito",
  Transfers: "Transferências",
  "Legal obligations": "Obrigações legais",
  Services: "Serviços",
  Telecommunications: "Telecom",
  Internet: "Internet",
  Mobile: "Celular",
  TV: "TV",
  Education: "Educação",
  "Online courses": "Cursos online",
  University: "Faculdade",
  School: "Escola",
  Kindergarten: "Creche",
  "Wellness and fitness": "Bem-estar",
  "Gyms and fitness centers": "Academia",
  "Sports practice": "Esportes",
  Wellness: "Bem-estar",
  Tickets: "Ingressos",
  "Stadiums and arenas": "Estádios",
  "Landmarks and museums": "Museus",
  "Cinema, theater and concerts": "Cinema e shows",
  Shopping: "Compras",
  "Online shopping": "Compras online",
  Electronics: "Eletrônicos",
  "Pet supplies and vet": "Pet",
  "Clothing": "Roupas",
  "Kids and toys": "Infantil",
  Bookstore: "Livraria",
  "Tobacco": "Tabaco",
  "Office supplies": "Papelaria",
  "Digital services": "Serviços digitais",
  "Gaming": "Games",
  "Video streaming": "Streaming de vídeo",
  "Music streaming": "Streaming de música",
  Groceries: "Mercado",
  "Food and drinks": "Alimentação",
  "Eating out": "Restaurantes",
  "Food delivery": "Delivery",
  Travel: "Viagem",
  Airport: "Aeroporto",
  Airlines: "Companhias aéreas",
  Accomodation: "Hospedagem",
  "Mileage programs": "Milhas",
  "Bus tickets": "Ônibus",
  Donations: "Doações",
  Gambling: "Apostas",
  "Lottery": "Loteria",
  "Online bet": "Apostas online",
  Taxes: "Impostos",
  "Income taxes": "Imposto de renda",
  "Taxes on investments": "Impostos s/ investimentos",
  "Tax on financial operations": "IOF",
  "Bank fees": "Tarifas bancárias",
  "Account fees": "Tarifa de conta",
  "Wire transfer fees and ATM fees": "Tarifas de transferência/saque",
  "Credit card fees": "Tarifas do cartão",
  Housing: "Moradia",
  Rent: "Aluguel",
  Utilities: "Contas da casa",
  Water: "Água",
  Electricity: "Luz",
  Gas: "Gás",
  Houseware: "Casa",
  "Urban land and building tax": "IPTU",
  Healthcare: "Saúde",
  Dentist: "Dentista",
  Pharmacy: "Farmácia",
  Optometry: "Ótica",
  Hospital: "Hospital e clínicas",
  Transportation: "Transporte",
  "Taxi and ride-hailing": "Táxi e corrida por app",
  "Public transportation": "Transporte público",
  "Car rental": "Aluguel de carro",
  "Bicycle": "Bicicleta",
  Automotive: "Automóvel",
  "Gas stations": "Combustível",
  Parking: "Estacionamento",
  "Tolls and in vehicle payment": "Pedágio",
  "Vehicle ownership taxes and fees": "IPVA e taxas",
  "Vehicle maintenance": "Manutenção do carro",
  "Traffic tickets": "Multas",
  Insurance: "Seguros",
  "Life insurance": "Seguro de vida",
  "Home insurance": "Seguro residencial",
  "Health insurance": "Plano de saúde",
  "Vehicle insurance": "Seguro do carro",
  Leisure: "Lazer",
  "Loans and financing": "Empréstimos",
  "Real estate financing": "Financiamento imobiliário",
  "Vehicle financing": "Financiamento de veículo",
  "Student loan": "Crédito estudantil",
  "Variable income": "Renda variável",
  Margin: "Margem",
  "Proceeds interests and dividends": "Rendimentos",
  "Same person transfer - CASH": "Transferência entre contas",
  "Same person transfer - PIX": "Transferência entre contas",
  "Same person transfer - TED": "Transferência entre contas",
  "Transfer - Bank Slip": "Boleto",
  "Transfer - DOC": "DOC",
  "Transfer - Foreign Exchange": "Câmbio",
  "Third party transfers": "Transferência para terceiros",
  "Third party transfer - Bank Slip": "Boleto para terceiros",
  "Third party transfer - Debit Card": "Débito para terceiros",
  "Third party transfer - DOC": "DOC para terceiros",
  "Third party transfer - PIX": "PIX para terceiros",
  "Third party transfer - TED": "TED para terceiros",
  "Blocked balances": "Saldo bloqueado",
  Alimony: "Pensão alimentícia",
  "Online Courses": "Cursos online",
  "Sports goods": "Artigos esportivos",
  Cashback: "Cashback",
  "Airport and airlines": "Passagens aéreas",
  "Hospital clinics and labs": "Hospital e clínicas",
  Other: "Outros",
};

export function categoryLabel(t: Pick<Transaction, "category">): string {
  if (!t.category) return "Sem categoria";
  return PT[t.category] ?? t.category;
}

export { isInternal };

export function isExpense(t: Transaction): boolean {
  return t.type === "DEBIT" && !isInternal(t);
}
export function cardIds(s: Snapshot): Set<string> {
  return new Set(s.accounts.filter((a) => a.type === "CREDIT").map((a) => a.id));
}
/** Crédito no cartão que não é pagamento de fatura: estorno, abate dos gastos. */
export function isRefund(t: Transaction, cards: Set<string>): boolean {
  return t.type === "CREDIT" && cards.has(t.accountId) && !isInternal(t);
}
export function isIncome(t: Transaction, cards: Set<string>): boolean {
  return t.type === "CREDIT" && !cards.has(t.accountId) && !isInternal(t);
}
/**
 * Data de hoje (YYYY-MM-DD) no fuso do usuário. Na Vercel o servidor roda em UTC, e aí o dia virava às 21h no Brasil:
 * uma parcela de amanhã já entrava como gasto de hoje. APP_TZ muda o fuso; o padrão é o de Brasília.
 */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
export const today = () => {
  // Criar o formatador de Intl é caro (~0,3 ms) e isFuture() chama today() uma vez por transação: um por fuso, reaproveitado.
  const tz = process.env.APP_TZ || "America/Sao_Paulo";
  let f = dayFormats.get(tz);
  if (!f) dayFormats.set(tz, (f = new Intl.DateTimeFormat("sv-SE", { timeZone: tz })));
  return f.format(new Date());
};
export function isFuture(t: Transaction): boolean {
  return String(t.date).slice(0, 10) > today();
}

/** Final do cartão usado na compra; a Pluggy manda "0000" ou nada quando não há cartão. */
export function cardNumber(t: Transaction): string | null {
  const n = t.creditCardMetadata?.cardNumber?.slice(-4);
  return n && n !== "0000" ? n : null;
}

/** Nome para mostrar, sem o prefixo do banco nem a parcela: "Compra no débito|Loja 2/3" vira "Loja". */
export const txName = (t: Transaction) =>
  (t.merchant?.name || (t.description ?? "").split("|").pop() || "Sem descrição").replace(/\s+/g, " ").replace(/ \d+\/\d+\s*$/, "").trim();

/** Agrupa por cartão, do maior gasto para o menor. */
export function groupByCard(txs: Transaction[]) {
  const map = new Map<string | null, Transaction[]>();
  for (const t of txs) map.set(cardNumber(t), [...(map.get(cardNumber(t)) ?? []), t]);
  return [...map.entries()]
    .map(([last4, list]) => ({ last4, txs: list, total: list.reduce((x, t) => x + t.amount, 0) }))
    .sort((a, b) => b.total - a.total);
}

/** Gastos do mês por cartão, já sem os estornos. */
export function spendingByCard(s: Snapshot, month: string) {
  const cards = cardIds(s);
  return groupByCard(countedTx(s).filter((t) => cards.has(t.accountId) && monthKey(t.date) === month && !isInternal(t)));
}

/** Como o app chama quem usa o app, qualquer que seja o nome cadastrado. */
export const ME = "Eu";
export const ownerOf = (t: Transaction, cards: Cards) => t.owner ?? ownerOfCard(cardNumber(t), cards);
export const ownerOfCard = (last4: string | null, cards: Cards) => cards[last4 ?? ""]?.owner || ME;

/** O mesmo snapshot sem as compras de outras pessoas. */
export function onlyMine(s: Snapshot, cards: Cards): Snapshot {
  return { ...s, transactions: s.transactions.filter((t) => ownerOf(t, cards) === ME) };
}

/** Soma por pessoa, o usuário primeiro. Espera só compras e estornos de cartão. */
export function byOwner(txs: Transaction[], cards: Cards) {
  const map = new Map([[ME, 0]]);
  for (const t of txs) map.set(ownerOf(t, cards), (map.get(ownerOf(t, cards)) ?? 0) + t.amount);
  return [...map.entries()].map(([owner, total]) => ({ owner, total }));
}

/** Marca da linha de compras sem dono definido em byOwnerOpen. */
export const OPEN_OWNER = "dono a definir";

/**
 * Como byOwner, mas as compras que o app não conseguiu atribuir (ownerOpen) saem numa linha própria, para as linhas
 * fecharem com o total da fatura. Sem compras assim, o resultado é o mesmo de byOwner.
 */
export function byOwnerOpen(txs: Transaction[], cards: Cards) {
  const open = txs.filter((t) => t.ownerOpen && t.owner === undefined);
  const rows = byOwner(txs.filter((t) => !open.includes(t)), cards);
  return open.length ? [...rows, { owner: OPEN_OWNER, total: open.reduce((x, t) => x + t.amount, 0), open: true }] : rows;
}

/** Entradas e saídas, com os estornos já abatidos das saídas. */
export function totals(txs: Transaction[], cards: Set<string>) {
  const v = { income: 0, expense: 0 };
  for (const t of txs) {
    if (isExpense(t)) v.expense += Math.abs(t.amount);
    else if (isRefund(t, cards)) v.expense -= Math.abs(t.amount);
    else if (isIncome(t, cards)) v.income += Math.abs(t.amount);
  }
  return v;
}

const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const brl = (n: number) => real.format(n);

export const monthKey = (d: string | Date) => String(d).slice(0, 7); // YYYY-MM
export const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
};

export function accountLabel(a: Account | undefined): string {
  if (!a) return "?";
  if (a.type === "CREDIT") return `Cartão ${a.marketingName ?? a.name} •${a.number?.slice(-4) ?? ""}`;
  return a.marketingName ?? a.name;
}

export const bankColor = (name: string) => banks.find((b) => b.name === name)?.color ?? "#4a4a50";

export function institution(s: Snapshot, a: Account): string {
  // Items MeuPluggy aparecem como "MeuPluggy"; o nome do banco vem na conta.
  const item = s.items.find((i) => i.id === a.itemId);
  const name = item?.connector?.name ?? "";
  if (/meu ?pluggy/i.test(name)) {
    const names = s.accounts.filter((x) => x.itemId === a.itemId).map((x) => `${x.name} ${x.marketingName ?? ""}`).join(" ");
    return banks.find((b) => new RegExp(b.match, "i").test(names))?.name ?? a.name;
  }
  return name || a.name;
}

/** Cofrinhos/caixinhas: vêm como saldo reservado da conta, fora do saldo e dos investimentos. */
export function savingsBoxes(s: Snapshot) {
  return s.accounts.flatMap((a) =>
    (a.bankData?.reservedBalances ?? []).map((r) => ({
      id: r.identification,
      accountId: a.id,
      name: r.name ?? "Reserva",
      bank: institution(s, a),
      amount: r.availableAmounts.reduce((x, v) => x + v.amount, 0),
    })),
  );
}

/**
 * Investimentos e cofrinhos juntos por instituição, do maior para o menor saldo. Dentro de cada banco, as aplicações
 * saem agrupadas por tipo (10 linhas de renda fixa viram um grupo só). Investimento sem conta conhecida vai em "Outros".
 */
export function investmentsByBank(s: Snapshot) {
  const banks = new Map<string, { bank: string; total: number; boxes: ReturnType<typeof savingsBoxes>; types: Map<string, { type: string; total: number; profit: number; items: Snapshot["investments"] }> }>();
  const entry = (bank: string) => {
    let e = banks.get(bank);
    if (!e) banks.set(bank, (e = { bank, total: 0, boxes: [], types: new Map() }));
    return e;
  };
  for (const b of savingsBoxes(s)) {
    const e = entry(b.bank);
    e.boxes.push(b);
    e.total += b.amount;
  }
  for (const i of s.investments) {
    const account = s.accounts.find((a) => a.itemId === i.itemId);
    const e = entry(account ? institution(s, account) : "Outros");
    const g = e.types.get(i.type) ?? { type: i.type, total: 0, profit: 0, items: [] };
    g.items.push(i);
    g.total += i.balance ?? 0;
    g.profit += i.amountProfit ?? 0;
    e.types.set(i.type, g);
    e.total += i.balance ?? 0;
  }
  return [...banks.values()]
    .map((e) => ({ ...e, types: [...e.types.values()].sort((a, b) => b.total - a.total) }))
    .sort((a, b) => b.total - a.total);
}

export function overview(s: Snapshot) {
  const bank = s.accounts.filter((a) => a.type === "BANK");
  const cards = s.accounts.filter((a) => a.type === "CREDIT");
  const cash = bank.reduce((x, a) => x + (a.balance ?? 0), 0);
  const cardDebt = cards.reduce((x, a) => x + (a.balance ?? 0), 0);
  const invested =
    s.investments.reduce((x, i) => x + (i.balance ?? 0), 0) + savingsBoxes(s).reduce((x, b) => x + b.amount, 0);
  const loanDebt = s.loans.reduce((x, l) => x + (l.payments?.contractOutstandingBalance ?? 0), 0);
  return {
    cash,
    cardDebt,
    invested,
    loanDebt,
    netWorth: cash + invested - cardDebt - loanDebt,
  };
}

/** Inclui pendentes: compras da fatura aberta ficam PENDING até ela fechar. Parcelas futuras ficam fora. */
export function countedTx(s: Snapshot) {
  return s.transactions.filter((t) => !isFuture(t));
}

export function monthly(s: Snapshot, n = 6, until = "9999-12") {
  const cards = cardIds(s);
  const map = new Map<string, Transaction[]>();
  for (const t of countedTx(s)) {
    const k = monthKey(t.date);
    const txs = map.get(k);
    if (txs) txs.push(t);
    else map.set(k, [t]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([month]) => month <= until)
    .slice(-n)
    .map(([month, txs]) => ({ month, ...totals(txs, cards) }));
}

export function byCategory(s: Snapshot, month: string) {
  const cards = cardIds(s);
  const map = new Map<string, number>();
  for (const t of countedTx(s)) {
    const refund = isRefund(t, cards);
    if (monthKey(t.date) !== month || !(isExpense(t) || refund)) continue;
    const k = groupId(t);
    map.set(k, (map.get(k) ?? 0) + (refund ? -1 : 1) * Math.abs(t.amount));
  }
  // Estorno maior que o gasto do mês na categoria: não mostra barra negativa.
  return [...map.entries()].filter(([, total]) => total > 0).map(([id, total]) => ({ ...groupInfo(s, id), total })).sort((a, b) => b.total - a.total);
}

export function topMerchants(s: Snapshot, month: string, n = 8) {
  const map = new Map<string, { total: number; count: number }>();
  for (const t of countedTx(s)) {
    if (monthKey(t.date) !== month || !isExpense(t)) continue;
    const k = txName(t);
    const v = map.get(k) ?? { total: 0, count: 0 };
    v.total += Math.abs(t.amount);
    v.count++;
    map.set(k, v);
  }
  return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total).slice(0, n);
}

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
/** Mês vindo da URL (?mes=YYYY-MM); sem valor válido, o mês atual. */
export function parseMonth(v: unknown): string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : today().slice(0, 7);
}

/** Até quando vão os dados de cada banco. A conexão do Meu Pluggy só renova uma vez por dia e recusa pedido manual. */
export function bankDates(s: Snapshot): string {
  return s.items
    .filter((i) => i.lastUpdatedAt)
    .map((i) => {
      const account = s.accounts.find((a) => a.itemId === i.id);
      const when = new Date(i.lastUpdatedAt!).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      return `${account ? institution(s, account) : i.connector.name} até ${when}`;
    })
    .join("; ");
}
