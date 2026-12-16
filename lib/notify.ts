import "server-only";
import { today } from "./analytics";
import { sendMail } from "./mail";
import { hasSubs, sendPush } from "./push";
import { kvGet, kvPut } from "./kv";
import { me } from "./accounts";
import { loadAlerts, loadView } from "./view";

const KEY = "alerts-mailed.json";

/** Manda por e-mail e por notificação no celular os avisos críticos e de atenção do mês que ainda não foram enviados. Chamar dentro do tenant. */
export async function mailAlerts(): Promise<number> {
  const { email } = await me();
  const canMail = email.includes("@"); // PC sem login: não há e-mail; o push vale só se houver aparelho ativado
  if (!canMail && !(await hasSubs())) return 0;
  const loaded = await loadView();
  if (!loaded) return 0;
  const { open } = await loadAlerts(loaded, today().slice(0, 7));
  const sent: string[] = JSON.parse((await kvGet(KEY)) ?? "[]");
  const fresh = open.filter((a) => a.level !== "info" && !sent.includes(a.id));
  if (!fresh.length) return 0;
  const url = process.env.APP_URL;
  const body = fresh.map((a) => `• ${a.text}`).join("\n") + (url ? `\n\nAbrir o app: ${url}` : "");
  const title = `Minhas Finanças: ${fresh.length} aviso(s) novo(s)`;
  const mailed = canMail && (await sendMail(email, title, body));
  const pushed = await sendPush(title, fresh.slice(0, 3).map((a) => a.text).join("\n") + (fresh.length > 3 ? `\n+${fresh.length - 3}` : ""), "/");
  if (!mailed && !pushed) return 0;
  // Guarda só os do mês atual para a lista não crescer para sempre.
  const month = today().slice(0, 7);
  await kvPut(KEY, JSON.stringify([...sent.filter((id) => id.startsWith(month)), ...fresh.map((a) => a.id)]));
  return fresh.length;
}
