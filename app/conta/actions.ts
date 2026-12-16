"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { addUser, me, removeUser } from "@/lib/accounts";
import { sendMail } from "@/lib/mail";
import { clearCredentials, saveCredentials } from "@/lib/pluggy";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function savePluggy(form: FormData) {
  await saveCredentials(str(form, "clientId"), str(form, "clientSecret"), str(form, "itemIds"));
  revalidatePath("/", "layout");
}

export async function removePluggy() {
  await clearCredentials();
  revalidatePath("/", "layout");
}

export async function inviteUser(form: FormData) {
  const email = str(form, "email");
  await addUser(email, form.get("admin") ? "admin" : "user");
  const host = (await headers()).get("host");
  await sendMail(email, "Você foi liberado nas Minhas Finanças", `Você foi liberado para usar o app.\nEntre com este e-mail em https://${host}\nDepois cadastre suas credenciais da Pluggy em Minha conta.`);
  revalidatePath("/conta");
}

export async function dropUser(form: FormData) {
  const email = str(form, "email");
  if (email === (await me()).email) throw new Error("Você não pode remover a si mesmo.");
  await removeUser(email);
  revalidatePath("/conta");
}
