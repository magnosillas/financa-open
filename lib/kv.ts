import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { DATA_DIR } from "./config";

/**
 * Armazenamento por chave ("snapshot.json", "chats/<id>.json"). Com DATABASE_URL (Postgres/Neon, nuvem) grava
 * na tabela kv; sem ela, grava arquivos em DATA_DIR com os mesmos nomes (PC). O resto do app não sabe a diferença.
 */
const url = process.env.DATABASE_URL;
const sql = url ? neon(url) : null;

/** Multi-tenant fica para depois: hoje todo mundo é o tenant "default". Quando houver contas, só esta função muda (ex.: e-mail do Access). */
const tenant = () => "default";

// shortcut: tabela criada no primeiro uso, sem migrations; criar uma pasta de migrations se o esquema crescer.
let ready: Promise<unknown> | null = null;
const table = () => (ready ??= sql!`create table if not exists kv (tenant text not null default 'default', key text not null, value text not null, updated_at timestamptz not null default now(), primary key (tenant, key))`);

const file = (key: string) => path.join(DATA_DIR, key);

export async function kvGet(key: string): Promise<string | null> {
  if (sql) {
    await table();
    const r = await sql`select value from kv where tenant = ${tenant()} and key = ${key}`;
    return (r[0]?.value as string | undefined) ?? null;
  }
  try {
    return await fs.readFile(file(key), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function kvPut(key: string, value: string): Promise<void> {
  if (sql) {
    await table();
    await sql`insert into kv (tenant, key, value) values (${tenant()}, ${key}, ${value}) on conflict (tenant, key) do update set value = excluded.value, updated_at = now()`;
    return;
  }
  await fs.mkdir(path.dirname(file(key)), { recursive: true });
  const tmp = file(key) + ".tmp";
  await fs.writeFile(tmp, value);
  await fs.rename(tmp, file(key));
}

export async function kvDelete(key: string): Promise<void> {
  if (sql) {
    await table();
    await sql`delete from kv where tenant = ${tenant()} and key = ${key}`;
  } else await fs.rm(file(key), { force: true });
}

/** Chaves que começam com `dir/` (um nível). */
export async function kvList(dir: string): Promise<string[]> {
  if (sql) {
    await table();
    const r = await sql`select key from kv where tenant = ${tenant()} and starts_with(key, ${dir + "/"})`;
    return r.map((x) => x.key as string);
  }
  const names = await fs.readdir(file(dir)).catch(() => [] as string[]);
  return names.map((n) => `${dir}/${n}`);
}
