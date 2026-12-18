import "server-only";
import { kvGet, kvPut } from "./kv";
import { tenant, withTenant } from "./tenant";

/**
 * Quem pode entrar e quem administra. O Access só prova o e-mail (qualquer conta Google); a lista de liberados
 * mora aqui, no banco ("_system"), e o admin a edita pelo app. ADMIN_EMAILS (variável) é o admin inicial e nunca perde acesso.
 */
/** vault: obrigatório criar a senha de proteção dos dados no primeiro acesso (quem foi convidado depois da criptografia pessoal). */
export type User = { email: string; role: "admin" | "user"; addedAt: string; vault?: boolean };

const clean = (e: string) => e.trim().toLowerCase();
const adminEnv = () => (process.env.ADMIN_EMAILS ?? "").split(",").map(clean).filter(Boolean);
const sys = <T>(fn: () => Promise<T>) => withTenant("_system", fn);

let cache: { at: number; users: User[] } | null = null;
export const readUsers = async (): Promise<User[]> => {
  if (cache && Date.now() - cache.at < 15_000) return cache.users;
  const users = await sys(async () => JSON.parse((await kvGet("users.json")) ?? "[]") as User[]);
  cache = { at: Date.now(), users };
  return users;
};
const writeUsers = async (users: User[]) => {
  await sys(() => kvPut("users.json", JSON.stringify(users, null, 2)));
  cache = null;
};

export async function accessOf(email: string): Promise<{ allowed: boolean; admin: boolean }> {
  const e = clean(email);
  if (adminEnv().includes(e)) return { allowed: true, admin: true };
  const u = (await readUsers()).find((x) => x.email === e);
  return { allowed: !!u, admin: u?.role === "admin" };
}

/** Dono da instalação: o PC sem login ou o primeiro administrador do ADMIN_EMAILS. Só ele herda as credenciais da Pluggy das variáveis de ambiente. */
export async function isOwner(): Promise<boolean> {
  const email = await tenant();
  return email === "default" || email === adminEnv()[0];
}

/** "default" (PC sem login) é do dono do PC: acesso total. */
export async function me(): Promise<{ email: string; allowed: boolean; admin: boolean }> {
  const email = await tenant();
  return email === "default" ? { email, allowed: true, admin: true } : { email, ...(await accessOf(email)) };
}

export async function assertAllowed(email: string): Promise<void> {
  if (!(await accessOf(email)).allowed) throw new Error("Sem acesso. Peça ao administrador para liberar o seu e-mail.");
}

async function requireAdmin() {
  if (!(await me()).admin) throw new Error("Só o administrador faz isso.");
}

export async function addUser(email: string, role: User["role"] = "user"): Promise<void> {
  await requireAdmin();
  const e = clean(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("E-mail inválido.");
  const all = await readUsers();
  const old = all.find((u) => u.email === e);
  await writeUsers([...all.filter((u) => u.email !== e), { ...old, email: e, role, addedAt: old?.addedAt ?? new Date().toISOString(), vault: old ? old.vault : true }]);
}

export async function setRole(email: string, role: User["role"]): Promise<void> {
  await requireAdmin();
  const e = clean(email);
  if (e === (await me()).email) throw new Error("Você não pode mudar o próprio papel.");
  await writeUsers((await readUsers()).map((u) => (u.email === e ? { ...u, role } : u)));
}

export async function removeUser(email: string): Promise<void> {
  await requireAdmin();
  const e = clean(email);
  if (adminEnv().includes(e)) throw new Error("O administrador inicial não pode ser removido.");
  await writeUsers((await readUsers()).filter((u) => u.email !== e));
}

/** Para lib/erase.ts, que já conferiu quem pode (a própria pessoa ou um administrador). */
export const removeUserUnchecked = async (email: string): Promise<void> => writeUsers((await readUsers()).filter((u) => u.email !== clean(email)));
export const adminEnvEmails = adminEnv;

/** Quem a sincronização diária percorre: administradores e usuários liberados. */
export async function allTenants(): Promise<string[]> {
  return [...new Set([...adminEnv(), ...(await readUsers()).map((u) => u.email)])];
}
