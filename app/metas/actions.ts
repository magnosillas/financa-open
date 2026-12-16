"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { privacy } from "@/lib/privacy";
import { readGoals, writeGoals } from "@/lib/store";

const num = (v: FormDataEntryValue | null) => Math.max(0, Number(String(v ?? "").replace(",", ".")) || 0);
const done = () => revalidatePath("/metas");

export async function addGoal(form: FormData) {
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const target = num(form.get("target"));
  if (!name || target <= 0 || (await privacy()).hidden) throw new Error("Dados inválidos");
  const deadline = /^\d{4}-\d{2}$/.test(String(form.get("deadline"))) ? `${form.get("deadline")}-01` : undefined;
  const box = String(form.get("box") ?? "") || undefined;
  await writeGoals([...(await readGoals()), { id: randomUUID(), name, target, saved: num(form.get("saved")), deadline, box }]);
  done();
}

/** Soma (ou, com valor negativo, tira) o que você guardou nesta meta. */
export async function addSaved(form: FormData) {
  if ((await privacy()).hidden) return;
  const id = String(form.get("id"));
  const delta = Number(String(form.get("delta") ?? "").replace(",", ".")) || 0;
  await writeGoals((await readGoals()).map((g) => (g.id === id ? { ...g, saved: Math.max(0, g.saved + delta) } : g)));
  done();
}

export async function removeGoal(form: FormData) {
  if ((await privacy()).hidden) return;
  await writeGoals((await readGoals()).filter((g) => g.id !== String(form.get("id"))));
  done();
}
