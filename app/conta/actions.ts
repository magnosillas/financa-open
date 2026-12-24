"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DK_COOKIE } from "@/lib/dk";
import { setAccessEmail } from "@/lib/cfAccess";
import { eraseUser } from "@/lib/erase";
import { kvRequest } from "@/lib/kv";
import { forgetUndo, undoRestore } from "@/lib/restore";
import { headers } from "next/headers";
import { addUser, me, removeUser, setRole } from "@/lib/accounts";
import { sendMail } from "@/lib/mail";
import { mailBackup, setMailBackup } from "@/lib/mailBackup";
import { addItem, clearCredentials, connectToken, removeItem, saveCredentials } from "@/lib/pluggy";
import { removeSub, saveSub, sendPush } from "@/lib/push";
import { newWidgetToken, revokeWidgetToken } from "@/lib/widget";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function savePluggy(form: FormData) {
  await saveCredentials(str(form, "clientId"), str(form, "clientSecret"));
  revalidatePath("/", "layout");
}

export async function newConnectToken(updateItemId?: string): Promise<string> {
  return connectToken(updateItemId);
}

export async function itemConnected(id: string) {
  await addItem(id);
  revalidatePath("/", "layout");
}

export async function dropItem(form: FormData) {
  await removeItem(str(form, "id"));
  revalidatePath("/", "layout");
}

export async function addItemById(form: FormData) {
  await addItem(str(form, "id").trim());
  revalidatePath("/", "layout");
}

export async function removePluggy() {
  await clearCredentials();
  revalidatePath("/", "layout");
}

export async function inviteUser(form: FormData) {
  const email = str(form, "email");
  await addUser(email, form.get("admin") ? "admin" : "user");
  // Libera também no Cloudflare Access (se configurado); se falhar, o convite vale e o admin é avisado.
  await setAccessEmail(email, true).catch((e: Error) => { throw new Error(`Liberado no app, mas não no Cloudflare: ${e.message}`); });
  // APP_URL evita confiar no header Host, que o cliente controla.
  const base = (process.env.APP_URL || `https://${(await headers()).get("host")}`).replace(/\/$/, "");
  await sendMail(email, "Você foi liberado nas Minhas Finanças", `Você foi liberado para usar o app.\nEntre com este e-mail em ${base}\nDepois cadastre suas credenciais da Pluggy em Minha conta.`);
  revalidatePath("/conta");
}

export async function dropUser(form: FormData) {
  const email = str(form, "email");
  if (email === (await me()).email) throw new Error("Você não pode remover a si mesmo.");
  await removeUser(email);
  await setAccessEmail(email, false).catch((e: Error) => { throw new Error(`Removido do app, mas não do Cloudflare: ${e.message}`); });
  revalidatePath("/conta");
}

export async function testMail() {
  const who = await me();
  if (!who.admin) throw new Error("Só o administrador testa o e-mail.");
  if (!(await sendMail(who.email, "Teste das Minhas Finanças", "Se você leu isto, o envio de e-mail está funcionando."))) throw new Error("Não enviou.");
}

export async function toggleAdmin(form: FormData) {
  await setRole(str(form, "email"), str(form, "role") === "admin" ? "user" : "admin");
  revalidatePath("/conta");
}

export async function subscribePush(sub: string) {
  await saveSub(JSON.parse(sub));
}
export async function unsubscribePush(endpoint: string) {
  await removeSub(endpoint);
}
export async function testPush() {
  if (!(await sendPush("Minhas Finanças", "Teste: as notificações estão funcionando neste aparelho.", "/conta"))) throw new Error("Nenhum aparelho recebeu. Ative as notificações de novo.");
}

export async function createWidgetToken() {
  await newWidgetToken();
  revalidatePath("/conta");
}
export async function dropWidgetToken() {
  await revokeWidgetToken();
  revalidatePath("/conta");
}

const CONFIRM = "APAGAR";

/** "Excluir meus dados": a pessoa digita APAGAR. Com "encerrar acesso" ela também sai da lista de liberados. */
export async function eraseMyData(form: FormData) {
  if (str(form, "confirm").trim().toUpperCase() !== CONFIRM) throw new Error(`Digite ${CONFIRM} para confirmar.`);
  const { accessRemoved } = await eraseUser((await me()).email, !!form.get("access"));
  (await cookies()).delete(DK_COOKIE);
  revalidatePath("/", "layout");
  if (accessRemoved) redirect("/") // o layout mostra "sem acesso" a quem saiu da lista;
}

export async function toggleMailBackup(form: FormData) {
  await setMailBackup(str(form, "on") === "1");
  revalidatePath("/conta");
}

export async function mailBackupNow() {
  if (!(await mailBackup(true))) throw new Error("Nada para enviar.");
  revalidatePath("/conta");
}

export async function undoMyRestore() {
  await kvRequest(undoRestore);
  revalidatePath("/", "layout");
}

export async function forgetMyUndo() {
  await forgetUndo();
  revalidatePath("/conta");
}

/** Administrador: remove a pessoa e apaga tudo o que ela tinha. */
export async function eraseOtherUser(form: FormData) {
  const email = str(form, "email");
  if (email === (await me()).email) throw new Error("Para apagar os seus dados use \"Excluir meus dados\".");
  if (str(form, "confirm").trim().toUpperCase() !== CONFIRM) throw new Error(`Digite ${CONFIRM} para confirmar.`);
  await eraseUser(email, true);
  revalidatePath("/conta");
}
