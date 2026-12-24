import type {
  Account,
  Category,
  CreditCardBills,
  Investment,
  Item,
  Loan,
  Transaction as PluggyTransaction,
} from "pluggy-sdk";

import type { Group } from "./categories";
import type { RecurringMarks } from "./recurring";

/**
 * bankCategory: a categoria original, presente só quando o usuário trocou a categoria.
 * owner: de quem é, quando não é o dono do cartão (ver owners.ts); ownerOpen: não deu para saber; ownerHint: palpite, só vale se o usuário confirmar.
 * group: categoria do app; ownerWhy e groupWhy: por que foi decidido assim; learned: categoria aprendida, não escolhida nela.
 * purchaseId, memo, inApp, ofx: vêm do extrato importado (ver ofx.ts); ofx: a Pluggy não tem esta.
 * unpairedWhy: entrada que o banco chama de transferência entre contas, mas sem a saída correspondente; conta como entrada de fora.
 * Nada disso vai para o arquivo.
 */
export type Transaction = PluggyTransaction & {
  bankCategory?: string | null; owner?: string; ownerWhy?: string; ownerOpen?: boolean; ownerHint?: { owner: string; why: string };
  group?: string; groupWhy?: string; learned?: boolean; internalWhy?: string; unpairedWhy?: string;
  purchaseId?: string; memo?: string; inApp?: boolean; ofx?: boolean;
};

/** Cartão por final (4 dígitos). owner vem do cadastro de pessoas, não do arquivo; sem ele, é do usuário. */
export type Cards = Record<string, { name?: string; owner?: string }>;

/** Tudo o que a gente guarda localmente depois de uma sincronização. */
export type Snapshot = {
  syncedAt: string;
  items: Item[];
  accounts: Account[];
  transactions: Transaction[];
  /** Faturas de cartão por accountId */
  bills: Record<string, CreditCardBills[]>;
  investments: Investment[];
  loans: Loan[];
  categories: Category[];
  /** Grupos de categoria, com os criados pelo usuário; preenchido na leitura, não vai para o arquivo. */
  groups?: Group[];
  /** O que o usuário marcou nos recorrentes; não vai para o arquivo do snapshot. */
  recurring?: RecurringMarks;
  /**
   * Conta que voltou com outro id e menos histórico do que o app já tinha (lib/reconnect.ts): antes deste dia vale o que
   * estava guardado, mesmo dentro do período que a Pluggy devolve.
   */
  since?: Record<string, string>;
  /** Erros parciais (ex.: um item falhou, os outros não) */
  errors: string[];
};

export type { Account, Category, CreditCardBills, Investment, Item, Loan };
