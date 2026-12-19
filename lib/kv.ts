import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { cache } from "react";
import { neon } from "@neondatabase/serverless";
import { DATA_DIR } from "./config";
import { assertAllowed } from "./accounts";
import { decrypt, encrypt } from "./crypto";
import { dataKey, Locked } from "./dk";
import { openWith, sealWith } from "./keywrap";
import { tenant } from "./tenant";

/**
 * Armazenamento por chave ("snapshot.json", "chats/<id>.json"). Com DATABASE_URL (Postgres/Neon, nuvem) grava
 * na tabela kv; sem ela, grava arquivos em DATA_DIR com os mesmos nomes (PC). O resto do app não sabe a diferença.
 */
const url = process.env.DATABASE_URL;
const sql = url ? neon(url) : null;

/** Cada pessoa é um tenant (o e-mail do Access); "default" é o PC sem login; "_system" é do sistema. Um e-mail sempre tem "@", então nunca coincide com os dois últimos. */
async function scope(): Promise<string> {
  const t = await tenant();
  if (t !== "default" && t !== "_system") await assertAllowed(t);
  return t;
}

// shortcut: tabela criada no primeiro uso, sem migrations; criar uma pasta de migrations se o esquema crescer.
let ready: Promise<unknown> | null = null;
const table = () => (ready ??= init());
/**
 * Leitura não espera o init(): ele só cria a tabela (que já existe) e faz migrações de uma vez só, mas varre a tabela
 * inteira e custava ~1 s no primeiro acesso de cada instância fria. Começa em segundo plano; só quando a tabela ainda
 * não existe (erro 42P01) a leitura espera por ele e tenta de novo. O tenant "default" (legado) ainda espera, porque o init
 * é quem o move para o administrador.
 */
const warm = async (t: string) => {
  if (t === "default") return table();
  table().catch(() => {});
};
const noTable = (e: unknown) => (e as { code?: string })?.code === "42P01" || /relation "kv" does not exist/i.test(String((e as Error)?.message));
async function read<T>(t: string, q: () => Promise<T>): Promise<T> {
  await warm(t);
  try {
    return await q();
  } catch (e) {
    if (!noTable(e)) throw e;
    await table();
    return q();
  }
}
async function init() {
  await sql!`create table if not exists kv (tenant text not null default 'default', key text not null, value text not null, updated_at timestamptz not null default now(), primary key (tenant, key))`;
  // Os dados de antes dos tenants ("default") passam para o primeiro administrador (ADMIN_EMAILS), uma vez e só se ele ainda não tiver dados.
  const admin = process.env.ADMIN_EMAILS?.split(",")[0]?.trim().toLowerCase();
  if (canEncrypt()) {
    const rows = await sql!`select tenant, key, value from kv where value not like 'enc_:%'`;
    // "and value = antigo": se outra instância gravou um valor novo nesse meio tempo, não o sobrescreve.
    for (const r of rows) await sql!`update kv set value = ${sealServer(r.value as string)} where tenant = ${r.tenant as string} and key = ${r.key as string} and value = ${r.value as string}`;
  }
  if (admin) await sql!`update kv set tenant = ${admin} where tenant = 'default' and not exists (select 1 from kv where tenant = ${admin})`;
}

/**
 * No Postgres os valores ficam criptografados. Dois níveis:
 * - "enc1:" chave do servidor (SECRETS_KEY): protege contra vazamento do banco, mas quem administra o servidor tem a chave.
 * - "enc2:" chave pessoal (lib/keywrap.ts): só a pessoa abre; vale para quem criou a senha (cofre em "vault.json").
 * Valores sem prefixo continuam legíveis e são regravados na migração de init(). Sem SECRETS_KEY grava em texto puro.
 * Nos arquivos do PC não há criptografia: são do próprio dono, em disco dele.
 */
const PREFIX = "enc1:";
const PREFIX2 = "enc2:";
/** O cofre da pessoa (chave de dados embrulhada). Fica no nível do servidor: precisa abrir antes de ela digitar a senha. */
export const VAULT_KEY = "vault.json";
export const hasDb = !!sql;
const canEncrypt = () => Buffer.from(process.env.SECRETS_KEY ?? "", "base64").length === 32;
const sealServer = (v: string) => (canEncrypt() ? PREFIX + encrypt(v) : v);
const openServer = (v: string) => (v.startsWith(PREFIX) ? decrypt(v.slice(PREFIX.length)) : v);

const yes = new Set<string>();
const no = new Map<string, number>();
/** Esta pessoa já tem cofre? Quem tem cofre grava só com a chave pessoal. */
async function hasVault(t: string): Promise<boolean> {
  if (yes.has(t)) return true;
  if (Date.now() - (no.get(t) ?? 0) < 3000) return false;
  const found = (await read(t, () => sql!`select 1 from kv where tenant = ${t} and key = ${VAULT_KEY}`)).length > 0;
  if (found) yes.add(t);
  else no.set(t, Date.now());
  return found;
}

async function seal(t: string, key: string, v: string): Promise<string> {
  if (key === VAULT_KEY || t === "_system" || !(await hasVault(t))) return sealServer(v);
  const dk = await dataKey();
  if (!dk) throw new Locked();
  return PREFIX2 + sealWith(dk, v);
}
async function open(v: string): Promise<string> {
  if (!v.startsWith(PREFIX2)) return openServer(v);
  const dk = await dataKey();
  if (!dk) throw new Locked();
  try {
    return openWith(dk, v.slice(PREFIX2.length)).toString("utf8");
  } catch {
    throw new Locked();
  }
}

/** Passa para a chave pessoal tudo o que a pessoa já tinha (e o que sobrou do servidor). Devolve quantos valores trocou. */
export async function kvMigrateToKey(dk: Buffer): Promise<number> {
  if (!sql) return 0;
  const t = await scope();
  await table();
  const rows = await sql`select key, value from kv where tenant = ${t} and key <> ${VAULT_KEY} and value not like 'enc2:%'`;
  for (const r of rows) await sql`update kv set value = ${PREFIX2 + sealWith(dk, openServer(r.value as string))} where tenant = ${t} and key = ${r.key as string} and value = ${r.value as string}`;
  return rows.length;
}

// "default" fica na raiz de DATA_DIR (os arquivos de hoje); os outros em tenants/<id>/.
const file = (t: string, key: string) => path.join(DATA_DIR, ...(t === "default" ? [] : ["tenants", encodeURIComponent(t)]), key);

/**
 * Memória de UMA requisição (React.cache): a mesma chave não vai duas vezes ao banco nem é aberta (descriptografada)
 * duas vezes. Antes, o layout e a página liam e processavam o snapshot cada um por si. Fora de uma renderização
 * (cron, rotas de API) cada chamada recebe um mapa novo, então não há dado velho. kvPut/kvDelete limpam a chave.
 */
type Memo = { raw: Map<string, Promise<string | null>>; opened: Map<string, Promise<string | null>>; queries: number; ms: number };
const memo = cache((): Memo => ({ raw: new Map(), opened: new Map(), queries: 0, ms: 0 }));
/** Quantas idas ao banco esta requisição já fez (vai para o log de desempenho). */
export const queryCount = () => memo().queries;
/** Quanto tempo (ms) essas idas ao banco levaram, contando a criação da tabela no primeiro uso da instância. */
export const queryMs = () => memo().ms;
const mk = (t: string, key: string) => `${t}\u0000${key}`;
const forget = (t: string, key: string) => {
  const m = memo();
  m.raw.delete(mk(t, key));
  m.opened.delete(mk(t, key));
};

/** Busca de uma vez várias chaves (uma ida ao banco em vez de uma por chave) e guarda na memória da requisição. */
export async function kvPrefetch(keys: string[]): Promise<void> {
  if (!sql) return;
  const t = await scope();
  const m = memo();
  const need = keys.filter((k) => !m.raw.has(mk(t, k)));
  if (!need.length) return;
  const q = (async () => {
    const t0 = Date.now();
    m.queries++;
    const rows = await read(t, () => sql`select key, value from kv where tenant = ${t} and key = any(${need})`);
    m.ms += Date.now() - t0;
    return new Map(rows.map((r) => [r.key as string, r.value as string]));
  })();
  for (const k of need) m.raw.set(mk(t, k), q.then((r) => r.get(k) ?? null));
  await q.catch(() => {}); // o erro aparece em quem ler a chave
}

export async function kvGet(key: string): Promise<string | null> {
  const t = await scope();
  if (sql) {
    const m = memo();
    const id = mk(t, key);
    let out = m.opened.get(id);
    if (!out) {
      let raw = m.raw.get(id);
      if (!raw) {
        raw = (async () => {
          const t0 = Date.now();
          m.queries++;
          const r = await read(t, () => sql`select value from kv where tenant = ${t} and key = ${key}`);
          m.ms += Date.now() - t0;
          return (r[0]?.value as string | undefined) ?? null;
        })();
        m.raw.set(id, raw);
      }
      out = raw.then((v) => (v === null ? null : open(v)));
      m.opened.set(id, out);
      out.catch(() => m.opened.delete(id)); // erro (ex.: cofre trancado) não fica guardado
    }
    return out;
  }
  try {
    return await fs.readFile(file(t, key), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function kvPut(key: string, value: string): Promise<void> {
  const t = await scope();
  forget(t, key);
  if (sql) {
    await table();
    await sql`insert into kv (tenant, key, value) values (${t}, ${key}, ${await seal(t, key, value)}) on conflict (tenant, key) do update set value = excluded.value, updated_at = now()`;
    forget(t, key);
    if (key === VAULT_KEY) yes.add(t);
    return;
  }
  await fs.mkdir(path.dirname(file(t, key)), { recursive: true });
  const tmp = file(t, key) + ".tmp";
  await fs.writeFile(tmp, value);
  await fs.rename(tmp, file(t, key));
}

export async function kvDelete(key: string): Promise<void> {
  const t = await scope();
  if (sql) {
    await table();
    await sql`delete from kv where tenant = ${t} and key = ${key}`;
    forget(t, key);
  } else await fs.rm(file(t, key), { force: true });
}

/** Chaves que começam com `dir/` (um nível). */
export async function kvList(dir: string): Promise<string[]> {
  const t = await scope();
  if (sql) {
    await table();
    const r = await sql`select key from kv where tenant = ${t} and starts_with(key, ${dir + "/"})`;
    return r.map((x) => x.key as string);
  }
  const names = await fs.readdir(file(t, dir)).catch(() => [] as string[]);
  return names.map((n) => `${dir}/${n}`);
}

/** Todas as chaves da pessoa (inclusive as de pastas, como chats/<id>.json). */
async function kvKeys(): Promise<string[]> {
  const t = await scope();
  if (sql) {
    await table();
    return (await sql`select key from kv where tenant = ${t} order by key`).map((x) => x.key as string);
  }
  const walk = async (dir: string, prefix: string): Promise<string[]> => {
    const ents = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const out: string[] = [];
    for (const e of ents) {
      if (e.name.endsWith(".tmp")) continue;
      if (e.isDirectory()) { if (!(t === "default" && ["tenants", "import"].includes(e.name) && !prefix)) out.push(...(await walk(path.join(dir, e.name), `${prefix}${e.name}/`))); }
      else out.push(prefix + e.name);
    }
    return out;
  };
  return walk(file(t, "").replace(/[\\/]$/, ""), "");
}

/** Chaves que não saem na exportação: o cofre (só serve ao app) e os segredos criptografados com a chave do servidor (credenciais da Pluggy e token do widget, ambos ".enc"). */
const NOT_EXPORTED = (k: string) => k === VAULT_KEY || k.endsWith(".enc");

/** Tudo o que o app guarda desta pessoa, já aberto (precisa da chave pessoal destravada). Serve ao "exportar meus dados". */
export async function kvExport(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const k of await kvKeys()) {
    if (NOT_EXPORTED(k)) continue;
    const v = await kvGet(k);
    if (v === null) continue;
    try { out[k] = JSON.parse(v); } catch { out[k] = v; }
  }
  return out;
}

/**
 * Apaga tudo de um tenant. Não confere permissão: quem chama (lib/erase.ts) já decidiu que a pessoa ou o administrador pode.
 * Nunca apaga o tenant do sistema.
 */
export async function kvPurgeTenant(t: string): Promise<void> {
  if (t === "_system") throw new Error("O espaço do sistema não pode ser apagado.");
  if (sql) {
    await table();
    await sql`delete from kv where tenant = ${t}`;
    memo().raw.clear();
    memo().opened.clear();
    yes.delete(t);
    no.delete(t);
    return;
  }
  if (t === "default") throw new Error("No modo arquivo (PC) apague a pasta de dados direto.");
  await fs.rm(path.join(DATA_DIR, "tenants", encodeURIComponent(t)), { recursive: true, force: true });
}
