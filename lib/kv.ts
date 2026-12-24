import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { cache } from "react";
import { neon } from "@neondatabase/serverless";
import { DATA_DIR } from "./config";
import { assertAllowed } from "./accounts";
import { decryptBytes, encrypt } from "./crypto";
import { dataKey, Locked } from "./dk";
import { openWith, sealWith } from "./keywrap";
import { pack, packed, unpack } from "./pack";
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
const table = () => (ready ??= init().catch((e) => {
  ready = null; // banco fora (ex.: cota): a próxima tentativa recomeça, em vez de a instância falhar para sempre
  throw e;
}));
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
    const rows = await sql!`select tenant, key, value from kv where left(value, 5) not in ('enc1:', 'enc2:')`;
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
 * O texto vai compactado (lib/pack.ts) antes de criptografar; os valores antigos, sem compactar, continuam abrindo.
 * Nos arquivos do PC não há criptografia: são do próprio dono, em disco dele.
 */
const PREFIX = "enc1:";
const PREFIX2 = "enc2:";
/** O cofre da pessoa (chave de dados embrulhada). Fica no nível do servidor: precisa abrir antes de ela digitar a senha. */
export const VAULT_KEY = "vault.json";
export const hasDb = !!sql;
const canEncrypt = () => Buffer.from(process.env.SECRETS_KEY ?? "", "base64").length === 32;
const sealServer = (v: string) => (canEncrypt() ? PREFIX + encrypt(pack(v)) : v);
const openServer = (v: string) => (v.startsWith(PREFIX) ? decryptBytes(v.slice(PREFIX.length)) : Buffer.from(v, "utf8"));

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
  return PREFIX2 + sealWith(dk, pack(v));
}
async function openBytes(v: string): Promise<Buffer> {
  if (!v.startsWith(PREFIX2)) return openServer(v);
  const dk = await dataKey();
  if (!dk) throw new Locked();
  try {
    return openWith(dk, v.slice(PREFIX2.length));
  } catch {
    throw new Locked();
  }
}
const open = async (v: string) => unpack(await openBytes(v));

/** Passa para a chave pessoal tudo o que a pessoa já tinha (e o que sobrou do servidor). Devolve quantos valores trocou. */
export async function kvMigrateToKey(dk: Buffer): Promise<number> {
  if (!sql) return 0;
  const t = await scope();
  await table();
  const rows = await sql`select key, value from kv where tenant = ${t} and key <> ${VAULT_KEY} and value not like 'enc2:%'`;
  for (const r of rows) await sql`update kv set value = ${PREFIX2 + sealWith(dk, pack(unpack(openServer(r.value as string))))} where tenant = ${t} and key = ${r.key as string} and value = ${r.value as string}`;
  return rows.length;
}

// "default" fica na raiz de DATA_DIR (os arquivos de hoje); os outros em tenants/<id>/.
const file = (t: string, key: string) => path.join(DATA_DIR, ...(t === "default" ? [] : ["tenants", encodeURIComponent(t)]), key);

/**
 * Memória de UMA requisição: a mesma chave não vai duas vezes ao banco nem é aberta (descriptografada) duas vezes.
 * Numa renderização vale a do React (cache), dividida entre o layout e a página. Fora dela (rotas de API, ações, cron) o
 * React não guarda nada: quem lê várias chaves roda dentro de kvRequest(). kvPut/kvDelete limpam a chave.
 */
type Memo = {
  raw: Map<string, Promise<string | null>>; opened: Map<string, Promise<string | null>>;
  /** Versão de cada linha: `seen` a do valor que foi lido, `versions` a que o banco informou por último. */
  seen: Map<string, string>; versions: Map<string, string>;
  queries: number; ms: number; bytes: number;
};
const newMemo = (): Memo => ({ raw: new Map(), opened: new Map(), seen: new Map(), versions: new Map(), queries: 0, ms: 0, bytes: 0 });
const rendering = cache(newMemo);
const request = new AsyncLocalStorage<Memo>();
const memo = () => request.getStore() ?? rendering();
/** Roda `fn` com uma memória só dela. Dentro de uma renderização (ou de outro kvRequest) aproveita a que já existe. */
export const kvRequest = <T>(fn: () => Promise<T>): Promise<T> => (request.getStore() || rendering() === rendering() ? fn() : request.run(newMemo(), fn));
/** O que esta requisição já pediu ao banco: idas, tempo e KB de valores recebidos (vai para o log de desempenho). */
export const kvStats = () => {
  const m = memo();
  return `consultas=${m.queries} banco=${m.ms}ms kb=${(m.bytes / 1024).toFixed(1)}`;
};
const mk = (t: string, key: string) => `${t}\u0000${key}`;
const forget = (t: string, key: string) => {
  const m = memo();
  for (const x of [m.raw, m.opened, m.seen, m.versions]) x.delete(mk(t, key));
};

/**
 * Últimos valores vistos por esta instância, do jeito que estão no banco (criptografados). Toda leitura continua indo ao
 * banco, mas leva a versão que já tem: o valor só volta se a linha mudou. Assim nunca há dado velho, e o snapshot
 * (o grosso da transferência) desce uma vez por instância e não uma vez por página.
 */
type Held = { rows: Map<string, { ver: string; value: string }>; size: number };
// No globalThis porque o Next carrega este arquivo uma vez para as páginas e outra para as rotas de API.
const shared = ((globalThis as { __kvHeld?: Held }).__kvHeld ??= { rows: new Map(), size: 0 });
const held = shared.rows;
const HELD_MAX = 32 * 1024 * 1024;
const drop = (id: string) => {
  shared.size -= held.get(id)?.value.length ?? 0;
  held.delete(id);
};
function hold(id: string, ver: string, value: string) {
  drop(id);
  if (value.length > HELD_MAX / 4 || !value.startsWith("enc")) return; // texto puro (sem SECRETS_KEY) não fica na memória
  held.set(id, { ver, value });
  shared.size += value.length;
  for (const old of held.keys()) {
    if (shared.size <= HELD_MAX) break;
    drop(old); // o Map guarda a ordem de uso: sai o mais antigo
  }
}

/** Uma ida ao banco: o valor de `keys` e só a versão de `versionsOf`. A versão muda a cada gravação da linha, inclusive ao trocar a chave de criptografia. */
async function fetchRows(t: string, keys: string[], versionsOf: string[] = []): Promise<Map<string, string>> {
  const m = memo();
  const have = keys.map((k) => held.get(mk(t, k)));
  const all = [...keys, ...versionsOf];
  // "=" nunca é uma versão: marca quem só quer a versão.
  const known = [...have.map((h) => h?.ver ?? ""), ...versionsOf.map(() => "=")];
  const t0 = Date.now();
  m.queries++;
  const rows = await read(t, () => sql!`
    select k.key, k.ver, case when n.ver = '=' or n.ver = k.ver then null else k.value end as value
    from (select key, value, xmin::text || '/' || extract(epoch from updated_at)::text as ver from kv where tenant = ${t} and key = any(${all})) k
    join unnest(${all}::text[], ${known}::text[]) as n(key, ver) on n.key = k.key`);
  m.ms += Date.now() - t0;
  const out = new Map<string, string>();
  for (const k of all) m.versions.set(mk(t, k), ""); // sem linha: a chave não existe
  for (const r of rows) {
    const key = r.key as string, ver = r.ver as string, id = mk(t, key);
    m.versions.set(id, ver);
    const i = keys.indexOf(key);
    if (i < 0) continue;
    const value = (r.value as string | null) ?? have[i]!.value;
    m.bytes += (r.value as string | null)?.length ?? 0;
    hold(id, ver, value);
    m.seen.set(id, ver);
    out.set(key, value);
  }
  for (const k of keys) if (!out.has(k)) drop(mk(t, k)), m.seen.set(mk(t, k), "");
  return out;
}

/** Busca de uma vez várias chaves (uma ida ao banco em vez de uma por chave) e guarda na memória da requisição. De `versionsOf` vem só a versão. */
export async function kvPrefetch(keys: string[], versionsOf: string[] = []): Promise<void> {
  if (!sql) return;
  const t = await scope();
  const m = memo();
  const need = keys.filter((k) => !m.raw.has(mk(t, k)));
  const vers = versionsOf.filter((k) => !need.includes(k) && !m.versions.has(mk(t, k)));
  if (!need.length && !vers.length) return;
  const q = fetchRows(t, need, vers);
  for (const k of need) {
    const one = q.then((r) => r.get(k) ?? null);
    one.catch(() => {});
    m.raw.set(mk(t, k), one);
  }
  await q.catch(() => {}); // o erro aparece em quem ler a chave
}

/** Impressão digital do estado atual dessas chaves, sem baixar os valores. Muda se qualquer uma for gravada, criada ou apagada. */
export async function kvVersions(keys: string[]): Promise<string> {
  await kvPrefetch([], keys);
  const t = await scope();
  const m = memo();
  if (keys.some((k) => !m.versions.has(mk(t, k)))) throw new Error("Não consegui ler o banco.");
  return keys.map((k) => m.versions.get(mk(t, k))).join("|");
}
/** A mesma impressão digital, mas dos valores que esta requisição de fato leu; null se faltou ler alguma. */
export async function kvSeen(keys: string[]): Promise<string | null> {
  const t = await scope();
  const m = memo();
  return keys.every((k) => m.seen.has(mk(t, k))) ? keys.map((k) => m.seen.get(mk(t, k))).join("|") : null;
}

export async function kvGet(key: string): Promise<string | null> {
  const t = await scope();
  if (sql) {
    const m = memo();
    const id = mk(t, key);
    let out = m.opened.get(id);
    if (!out) {
      let raw = m.raw.get(id);
      if (!raw) m.raw.set(id, (raw = fetchRows(t, [key]).then((r) => r.get(key) ?? null)));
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
    const sealed = await seal(t, key, value);
    const [r] = await sql`insert into kv (tenant, key, value) values (${t}, ${key}, ${sealed}) on conflict (tenant, key) do update set value = excluded.value, updated_at = now()
      returning xmin::text || '/' || extract(epoch from updated_at)::text as ver`;
    forget(t, key);
    hold(mk(t, key), r.ver as string, sealed); // quem ler em seguida não baixa de volta o que acabou de subir
    if (key === VAULT_KEY) yes.add(t);
    return;
  }
  await fs.mkdir(path.dirname(file(t, key)), { recursive: true });
  const tmp = file(t, key) + ".tmp";
  await fs.writeFile(tmp, value);
  await fs.rename(tmp, file(t, key));
}

/** Grava (texto) e apaga (null) várias chaves de uma vez: no Postgres vale tudo ou nada. */
export async function kvReplace(values: Record<string, string | null>): Promise<void> {
  const t = await scope();
  const all = Object.entries(values);
  if (!sql) {
    for (const [k, v] of all) await (v === null ? kvDelete(k) : kvPut(k, v));
    return;
  }
  await table();
  const sealed = await Promise.all(all.map(async ([k, v]) => [k, v === null ? null : await seal(t, k, v)] as const));
  await sql.transaction(sealed.map(([k, v]) => (v === null
    ? sql`delete from kv where tenant = ${t} and key = ${k}`
    : sql`insert into kv (tenant, key, value) values (${t}, ${k}, ${v}) on conflict (tenant, key) do update set value = excluded.value, updated_at = now()`)));
  for (const [k] of all) forget(t, k), drop(mk(t, k));
}

/** Regrava compactado um valor grande de antes da compactação. Não muda o conteúdo: confere que abre igual e só troca se ninguém gravou nesse meio tempo. */
export async function kvRepack(key: string): Promise<boolean> {
  if (!sql) return false;
  const t = await scope();
  const old = (await fetchRows(t, [key])).get(key);
  const ver = held.get(mk(t, key))?.ver;
  if (!old || !ver || !old.startsWith("enc")) return false;
  const bytes = await openBytes(old);
  if (packed(bytes) || !packed(pack(bytes.toString("utf8")))) return false;
  const text = bytes.toString("utf8");
  const next = await seal(t, key, text);
  if ((await open(next)) !== text) return false;
  const done = await sql`update kv set value = ${next} where tenant = ${t} and key = ${key} and xmin::text || '/' || extract(epoch from updated_at)::text = ${ver}`.then(() => true);
  forget(t, key);
  return done;
}

/** Quando a chave foi gravada pela última vez, sem baixar nem abrir o valor. */
export async function kvUpdatedAt(key: string): Promise<Date | null> {
  const t = await scope();
  if (sql) {
    const r = await read(t, () => sql!`select extract(epoch from updated_at)::float8 as at from kv where tenant = ${t} and key = ${key}`);
    return r[0] ? new Date(Number(r[0].at) * 1000) : null;
  }
  return fs.stat(file(t, key)).then((x) => x.mtime, () => null);
}

export async function kvDelete(key: string): Promise<void> {
  const t = await scope();
  if (sql) {
    await table();
    await sql`delete from kv where tenant = ${t} and key = ${key}`;
    forget(t, key);
    drop(mk(t, key));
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

/** Chaves que não saem na exportação: o cofre (só serve ao app) e os segredos criptografados com a chave do servidor (credenciais da Pluggy e token do widget, ambos ".enc"). Os "-cache.json" são contas prontas, refeitas sozinhas; "restore-undo.json" é a cópia de antes de restaurar (lib/restore.ts). */
const NOT_EXPORTED = (k: string) => k === VAULT_KEY || k.endsWith(".enc") || k.endsWith("-cache.json") || k === "restore-undo.json";

/** Tudo o que o app guarda desta pessoa, já aberto (precisa da chave pessoal destravada). Serve ao "exportar meus dados". */
export async function kvExport(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const keys = (await kvKeys()).filter((k) => !NOT_EXPORTED(k));
  await kvPrefetch(keys);
  for (const k of keys) {
    const v = await kvGet(k);
    if (v === null) continue;
    try { out[k] = JSON.parse(v); } catch { out[k] = v; }
  }
  return out;
}

/**
 * Os mesmos dados do exportar, sem abrir: os valores já trancados com a chave pessoal e o cofre. Não precisa da senha, então serve à
 * tarefa diária. O que ainda estiver com a chave do servidor fica de fora. `mark` muda quando algum dado muda.
 */
export async function kvSealed(): Promise<{ vault: string | null; rows: Record<string, string>; mark: string }> {
  if (!sql) return { vault: null, rows: {}, mark: "" };
  const vault = await kvGet(VAULT_KEY);
  const keys = (await kvKeys()).filter((k) => !NOT_EXPORTED(k));
  const found = await fetchRows(await scope(), keys);
  const rows = Object.fromEntries([...found].filter(([, v]) => v.startsWith(PREFIX2)).map(([k, v]) => [k, v.slice(PREFIX2.length)]));
  const mark = createHash("sha256").update(JSON.stringify([vault, Object.entries(rows).filter(([k]) => k !== "sync.json").sort()])).digest("base64url");
  return { vault, rows, mark };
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
    const m = memo();
    for (const x of [m.raw, m.opened, m.seen, m.versions]) x.clear();
    for (const id of [...held.keys()]) if (id.startsWith(mk(t, ""))) drop(id);
    yes.delete(t);
    no.delete(t);
    return;
  }
  if (t === "default") throw new Error("No modo arquivo (PC) apague a pasta de dados direto.");
  await fs.rm(path.join(DATA_DIR, "tenants", encodeURIComponent(t)), { recursive: true, force: true });
}
