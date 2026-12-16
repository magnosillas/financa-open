"use server";
import { revalidatePath } from "next/cache";
import { deleteChat } from "@/lib/chats";
import { privacy } from "@/lib/privacy";

export async function removeChat(id: string) {
  if ((await privacy()).hidden) return;
  await deleteChat(id);
  revalidatePath("/assistente");
}
