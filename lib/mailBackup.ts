import "server-only";
import { me } from "./accounts";
import { FORMAT } from "./backup";
import { kvGet, kvPut, kvSealed } from "./kv";
import { canMail, sendMail } from "./mail";
import { withTenant } from "./tenant";
import { vaultStatus } from "./vault";

/**
 * Cópia semanal por e-mail, para a própria pessoa, só se ela ligar. O anexo leva os dados do jeito que estão no banco, trancados
 * com a chave pessoal, e o cofre: abre só com a senha ou o código de recuperação. Por isso só existe para quem criou senha.
 * Quem ligou fica no espaço do sistema: a tarefa diária não consegue ler nada da pessoa.
 */
type Entry = { at?: string; mark?: string };
type Index = Record<string, Entry>;
const INDEX = "mail-backups.json";
const WEEK = 7 * 864e5;
const MAX = 18 * 1024 * 1024; // o Gmail recusa acima de 25 MB, e o anexo cresce um terço no envio

const sys = <T>(fn: () => Promise<T>) => withTenant("_system", fn);
const readIndex = () => sys(async () => JSON.parse((await kvGet(INDEX)) ?? "{}") as Index);
const setEntry = async (email: string, entry: Entry | null) => {
  const index = await readIndex();
  if (entry) index[email] = entry;
  else if (!(email in index)) return;
  else delete index[email];
  await sys(() => kvPut(INDEX, JSON.stringify(index)));
};

/** null: não se aplica (sem e-mail configurado no servidor ou sem login). */
export async function mailBackupState(): Promise<{ on: boolean; at?: string } | null> {
  const { email } = await me();
  if (!canMail() || !email.includes("@")) return null;
  const e = (await readIndex())[email];
  return { on: !!e, at: e?.at };
}

export async function setMailBackup(on: boolean): Promise<void> {
  const { email } = await me();
  if (!on) return setEntry(email, null);
  if ((await vaultStatus()) !== "open") throw new Error("Crie a senha em Proteção dos dados antes: é ela que tranca a cópia.");
  await setEntry(email, {});
  // Não saiu a primeira: não fica ligada, para ninguém contar com uma cópia que não existe.
  await mailBackup(true).catch(async (e) => {
    await setEntry(email, null);
    throw e;
  });
}
export const forgetMailBackup = (email: string) => setEntry(email, null);

/** Manda a cópia se a pessoa ligou, faz uma semana e algo mudou. `now` manda já. Chamar dentro do tenant. */
export async function mailBackup(now = false): Promise<boolean> {
  const { email } = await me();
  const entry = (await readIndex())[email];
  if (!entry) return false;
  // Uma hora de folga: a tarefa diária não roda sempre no mesmo minuto.
  if (!now && entry.at && Date.now() - Date.parse(entry.at) < WEEK - 36e5) return false;
  const { vault, rows, mark } = await kvSealed();
  if (!vault || !Object.keys(rows).length || (!now && mark === entry.mark)) return false;
  const exportedAt = new Date().toISOString();
  const file = JSON.stringify({ format: FORMAT, v: 1, exportedAt, account: email, vault: JSON.parse(vault), rows });
  if (file.length > MAX) throw new Error("A cópia passou do tamanho que cabe num e-mail. Baixe pelo Exportar meus dados.");
  const day = new Date(exportedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const ok = await sendMail(email, `Minhas Finanças: cópia dos seus dados de ${day}`,
    `Em anexo vai a cópia de tudo o que o app guarda sobre você, trancada com a sua senha de proteção.\n\nPara usar: Minha conta, Meus dados, Restaurar uma cópia. O app pede a senha que valia nesta data, ou o código de recuperação.\n\nGuarde pelo menos a mais recente. Para parar de receber, desligue em Minha conta.`,
    [{ filename: `minhas-financas-${exportedAt.slice(0, 10)}-trancada.json`, content: file }]);
  if (!ok) throw new Error("O e-mail não saiu.");
  await setEntry(email, { at: exportedAt, mark });
  return true;
}
