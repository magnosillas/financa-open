"use server";
import { revalidatePath } from "next/cache";
import { label } from "@/lib/people";
import { privacy } from "@/lib/privacy";
import { readPeople, writeCard, writePeople } from "@/lib/store";

export async function saveCard(form: FormData) {
  const last4 = String(form.get("last4"));
  if (!/^\d{4}$/.test(last4) || (await privacy()).hidden) return;
  const field = (k: string) => String(form.get(k) ?? "").trim().slice(0, 30);
  await writeCard(last4, field("name"));
  const owner = field("owner");
  if (owner) {
    const p = await readPeople();
    if (!p.people.some((x) => label(x) === owner)) throw new Error("Pessoa não cadastrada.");
    const people = p.people.map((x) => ({ ...x, cards: [...x.cards.filter((n) => n !== last4), ...(label(x) === owner ? [last4] : [])] }));
    await writePeople({ ...p, people });
  }
  revalidatePath("/", "layout");
}
