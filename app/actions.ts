"use server";
import { revalidatePath } from "next/cache";
import { parseMonth } from "@/lib/analytics";
import { privacy } from "@/lib/privacy";
import { readDismissed, writeDismissed } from "@/lib/store";

export async function dismissAlert(form: FormData) {
  const id = String(form.get("id")).slice(0, 200);
  if (!/^\d{4}-\d{2}\|/.test(id) || (await privacy()).hidden) return;
  await writeDismissed([...new Set([...(await readDismissed()), id])]);
  revalidatePath("/", "layout");
}

export async function restoreAlerts(form: FormData) {
  if ((await privacy()).hidden) return;
  const month = parseMonth(form.get("month"));
  await writeDismissed((await readDismissed()).filter((id) => !id.startsWith(`${month}|`)));
  revalidatePath("/", "layout");
}
