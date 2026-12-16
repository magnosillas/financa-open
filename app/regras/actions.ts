"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { privacy } from "@/lib/privacy";
import { ruleKey } from "@/lib/rules";
import { importFolder, importOfx, readOwners, readPeople, readSnapshot, readWords, writeOwners, writePeople, writeWords } from "@/lib/store";

export async function toggleSplit() {
  if ((await privacy()).hidden) return;
  const p = await readPeople();
  await writePeople({ ...p, split: !p.split });
  revalidatePath("/", "layout");
}

/** Nomes, quem é o usuário, uma pessoa nova e de quem é cada cartão: tudo num salvar só. */
export async function savePeople(form: FormData) {
  if ((await privacy()).hidden) return;
  const field = (k: string) => String(form.get(k) ?? "").trim().slice(0, 30);
  const p = await readPeople();
  const people = p.people.map((x) => ({ ...x, name: field(`name:${x.id}`) || x.name, me: form.get("me") === x.id }));
  if (field("new")) people.push({ id: randomUUID().slice(0, 8), name: field("new"), me: false, cards: [] });
  for (const [k, id] of form) {
    const n = /^card:(\d{4})$/.exec(k)?.[1];
    if (n && people.some((x) => x.id === id)) for (const x of people) x.cards = [...x.cards.filter((c) => c !== n), ...(x.id === id ? [n] : [])];
  }
  await writePeople({ ...p, people });
  revalidatePath("/", "layout");
}

/** Os cartões e as compras da pessoa voltam a contar como do usuário. */
export async function deletePerson(form: FormData) {
  if ((await privacy()).hidden) return;
  const p = await readPeople();
  await writePeople({ ...p, people: p.people.filter((x) => x.me || x.id !== form.get("id")) });
  await writeOwners(await readOwners());
  revalidatePath("/", "layout");
}

export async function importFiles(form: FormData) {
  if ((await privacy()).hidden) return;
  const files = form.getAll("ofx").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) throw new Error("Escolha um arquivo .ofx.");
  await importOfx(await Promise.all(files.map(async (f) => new Uint8Array(await f.arrayBuffer()))));
  revalidatePath("/", "layout");
}

export async function readFolder() {
  if ((await privacy()).hidden) return;
  await importFolder();
  revalidatePath("/", "layout");
}

/** Marca só as compras da lista. Cada resposta vira exemplo para as próximas da mesma loja. */
export async function reviewOwner(form: FormData) {
  if ((await privacy()).hidden) return;
  const owner = String(form.get("owner") ?? "").trim().slice(0, 30);
  const ids = new Set(form.getAll("id").map(String));
  const s = await readSnapshot();
  const found = s?.transactions.filter((t) => ids.has(t.id)) ?? [];
  if (!owner || !found.length) throw new Error("Compra não encontrada.");
  const o = await readOwners();
  for (const t of found) o.overrides[t.id] = owner;
  await writeOwners(o);
  revalidatePath("/", "layout");
}

export async function saveWords(form: FormData) {
  if ((await privacy()).hidden) return;
  const group = String(form.get("group"));
  const s = await readSnapshot();
  if (!s?.groups?.some((g) => g.id === group) || group === "interno") throw new Error("Categoria não existe mais.");
  const list = String(form.get("words") ?? "").slice(0, 5000).split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
  await writeWords({ ...(await readWords()), [group]: [...new Set(list)] });
  revalidatePath("/", "layout");
}

export async function saveOwnerRule(form: FormData) {
  if ((await privacy()).hidden) return;
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const owner = String(form.get("owner") ?? "").trim().slice(0, 30);
  const match = ruleKey({ description: name });
  if (!match || !owner) throw new Error("Diga a loja e de quem é.");
  const o = await readOwners();
  await writeOwners({ ...o, rules: [...o.rules.filter((r) => r.match !== match), { match, name, owner }] });
  revalidatePath("/", "layout");
}

export async function deleteOwnerRule(form: FormData) {
  if ((await privacy()).hidden) return;
  const o = await readOwners();
  await writeOwners({ ...o, rules: o.rules.filter((r) => r.match !== form.get("match")) });
  revalidatePath("/", "layout");
}
