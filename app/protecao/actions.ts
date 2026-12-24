"use server";
import { revalidatePath } from "next/cache";
import { changePassword, changeRecovery, createVault, lockDevice, unlock, MIN_PASSWORD } from "@/lib/vault";

export type VaultState = { error?: string; recovery?: string; ok?: boolean };
const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const msg = (e: unknown) => (e instanceof Error ? e.message : "Não consegui. Tente de novo.");

export async function setupAction(_: VaultState, form: FormData): Promise<VaultState> {
  const password = str(form, "password");
  if (password !== str(form, "confirm")) return { error: "As duas senhas não são iguais." };
  if (password.length < MIN_PASSWORD) return { error: `Use pelo menos ${MIN_PASSWORD} caracteres. Uma frase de várias palavras serve.` };
  try {
    const recovery = await createVault(password);
    revalidatePath("/", "layout");
    return { recovery };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function unlockAction(_: VaultState, form: FormData): Promise<VaultState> {
  try {
    const recovery = str(form, "recovery").trim();
    await unlock(recovery || str(form, "password"), recovery ? "recovery" : "password");
    revalidatePath("/", "layout");
    return {};
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function changePasswordAction(_: VaultState, form: FormData): Promise<VaultState> {
  if (str(form, "next") !== str(form, "confirm")) return { error: "As duas senhas novas não são iguais." };
  try {
    await changePassword(str(form, "current"), str(form, "next"));
    return { ok: true };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function newRecoveryAction(_: VaultState, form: FormData): Promise<VaultState> {
  try {
    return { recovery: await changeRecovery(str(form, "current")) };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function lockAction() {
  await lockDevice();
  revalidatePath("/", "layout");
}
