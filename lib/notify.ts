import "server-only";
import { today } from "./analytics";
import { sendMail } from "./mail";
import { kvGet, kvPut } from "./kv";
import { me } from "./accounts";
import { loadAlerts, loadView } from "./view";

const KEY = "alerts-mailed.json";

/** Manda por e-mail os avisos críticos e de atenção do mês que ainda não foram enviados. Chamar dentro do tenant. */
export async function mailAlerts(): Promise<number> {
  const { email } = await me();
  if (!email.includes("@")) return 0; // PC sem login: não há para quem mandar
  const loaded = await loadView();
  if (!loaded) return 0;
  const { open } = await loadAlerts(loaded, today().slice(0, 7));
  const sent: string[] = JSON.parse((await kvGet(KEY)) ?? "[]");
  const fresh = open.filter((a) => a.level !== "info" && !sent.includes(a.id));
  if (!fresh.length) return 0;
  const url = process.env.APP_URL;
  const body = fresh.map((a) => `• ${a.text}`).join("\n") + (url ? `\n\nAbrir o app: ${url}` : "");
  if (!(await sendMail(email, `Minhas Finanças: ${fresh.length} aviso(s) novo(s)`, body))) return 0;
  // Guarda só os do mês atual para a lista não crescer para sempre.
  const month = today().slice(0, 7);
  await kvPut(KEY, JSON.stringify([...sent.filter((id) => id.startsWith(month)), ...fresh.map((a) => a.id)]));
  return fresh.length;
}
