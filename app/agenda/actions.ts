"use server";
import { revalidatePath } from "next/cache";
import { privacy } from "@/lib/privacy";
import { ruleKey } from "@/lib/rules";
import { readRecurring, readSnapshot, writeRecurring } from "@/lib/store";

/** status vazio desfaz a marcação. */
export async function markRecurring(form: FormData) {
  if ((await privacy()).hidden) return;
  const key = String(form.get("key"));
  const status = String(form.get("status"));
  const { [key]: current, ...others } = await readRecurring();
  if (status === "" && current) await writeRecurring(others);
  else if (status === "cancelada" || status === "ignorar") {
    const charges = ((await readSnapshot())?.transactions ?? [])
      .filter((t) => ruleKey(t) === key)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!charges.length) throw new Error("Não achei essa cobrança. Recarregue a página.");
    const name = (charges[0].merchant?.name || charges[0].description).split("|").pop()!;
    await writeRecurring({ ...others, [key]: { status, name, last: String(charges[0].date).slice(0, 10) } });
  }
  revalidatePath("/", "layout");
}
