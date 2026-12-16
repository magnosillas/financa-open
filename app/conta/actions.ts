"use server";
import { revalidatePath } from "next/cache";
import { addUser, me, removeUser } from "@/lib/accounts";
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
  await addUser(str(form, "email"), form.get("admin") ? "admin" : "user");
  revalidatePath("/conta");
}

export async function dropUser(form: FormData) {
  const email = str(form, "email");
  if (email === (await me()).email) throw new Error("Você não pode remover a si mesmo.");
  await removeUser(email);
  revalidatePath("/conta");
}
