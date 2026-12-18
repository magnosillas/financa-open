import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { DATA_DIR } from "./config";
import { assertAllowed } from "./accounts";
import { decrypt, encrypt } from "./crypto";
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
async function init() {
  await sql!`create table if not exists kv (tenant text not null default 'default', key text not null, value text not null, updated_at timestamptz not null default now(), primary key (tenant, key))`;
  // Os dados de antes dos tenants ("default") passam para o primeiro administrador (ADMIN_EMAILS), uma vez e só se ele ainda não tiver dados.
  const admin = process.env.ADMIN_EMAILS?.split(",")[0]?.trim().toLowerCase();
  if (canEncrypt()) {
    const rows = await sql!`select tenant, key, value from kv where value not like ${PREFIX + "%"}`;
    // "and value = antigo": se outra instância gravou um valor novo nesse meio tempo, não o sobrescreve.
    for (const r of rows) await sql!`update kv set value = ${seal(r.value as string)} where tenant = ${r.tenant as string} and key = ${r.key as string} and value = ${r.value as string}`;
  }
  if (admin) await sql!`update kv set tenant = ${admin} where tenant = 'default' and not exists (select 1 from kv where tenant = ${admin})`;
}

/**
 * No Postgres os valores ficam criptografados (AES-256-GCM, SECRETS_KEY) com o prefixo "enc1:". Valores antigos, sem prefixo,
 * continuam legíveis e são regravados criptografados na migração de init(). Sem SECRETS_KEY grava em texto puro, como antes.
 * Nos arquivos do PC não há criptografia: são do próprio dono, em disco dele.
 */
const PREFIX = "enc1:";
const canEncrypt = () => Buffer.from(process.env.SECRETS_KEY ?? "", "base64").length === 32;
const seal = (v: string) => (canEncrypt() ? PREFIX + encrypt(v) : v);
const open = (v: string) => (v.startsWith(PREFIX) ? decrypt(v.slice(PREFIX.length)) : v);

// "default" fica na raiz de DATA_DIR (os arquivos de hoje); os outros em tenants/<id>/.
const file = (t: string, key: string) => path.join(DATA_DIR, ...(t === "default" ? [] : ["tenants", encodeURIComponent(t)]), key);

export async function kvGet(key: string): Promise<string | null> {
  const t = await scope();
  if (sql) {
    await table();
    const r = await sql`select value from kv where tenant = ${t} and key = ${key}`;
    const v = r[0]?.value as string | undefined;
    return v === undefined ? null : open(v);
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
  if (sql) {
    await table();
    await sql`insert into kv (tenant, key, value) values (${t}, ${key}, ${seal(value)}) on conflict (tenant, key) do update set value = excluded.value, updated_at = now()`;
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
