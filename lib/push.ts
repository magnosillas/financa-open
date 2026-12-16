import "server-only";
import * as webpush from "web-push";
import { decrypt, encrypt } from "./crypto";
import { kvGet, kvPut } from "./kv";
import { withTenant } from "./tenant";

type Keys = { publicKey: string; privateKey: string };
const system = <T>(fn: () => Promise<T>) => withTenant("_system", fn);

/** Chaves VAPID: do ambiente se houver; senão geradas uma vez e guardadas no banco (a privada criptografada). */
// shortcut: duas instâncias gerando ao mesmo tempo, na primeira vez, deixam só uma chave valer; quem ativou antes precisa ativar de novo.
async function keys(): Promise<Keys> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  const saved = await system(() => kvGet("vapid.json"));
  if (saved) {
    const k = JSON.parse(saved) as Keys;
    return { publicKey: k.publicKey, privateKey: decrypt(k.privateKey) };
  }
  const k = webpush.generateVAPIDKeys();
  await system(() => kvPut("vapid.json", JSON.stringify({ publicKey: k.publicKey, privateKey: encrypt(k.privateKey) })));
  return k;
}

export const vapidPublicKey = async () => (await keys()).publicKey;

type Sub = webpush.PushSubscription;
const read = async (): Promise<Sub[]> => JSON.parse((await kvGet("push-subs.json")) ?? "[]");

/** Um aparelho por endpoint; ativar de novo no mesmo aparelho só troca a assinatura. */
export async function saveSub(sub: Sub) {
  if (!sub?.endpoint?.startsWith("https://")) throw new Error("Assinatura inválida");
  await kvPut("push-subs.json", JSON.stringify([...(await read()).filter((x) => x.endpoint !== sub.endpoint), sub]));
}
export async function removeSub(endpoint: string) {
  await kvPut("push-subs.json", JSON.stringify((await read()).filter((x) => x.endpoint !== endpoint)));
}
export const hasSubs = async () => (await read()).length > 0;

/** Manda para todos os aparelhos da pessoa (tenant atual). Devolve quantos receberam; remove os aparelhos que o serviço diz que não existem mais. */
export async function sendPush(title: string, body: string, url = "/"): Promise<number> {
  const subs = await read();
  if (!subs.length) return 0;
  const k = await keys();
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || process.env.APP_URL || "https://example.com", k.publicKey, k.privateKey);
  const payload = JSON.stringify({ title, body, url });
  const gone: string[] = [];
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s, payload, { TTL: 86400 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.endpoint);
    }
  }));
  if (gone.length) await kvPut("push-subs.json", JSON.stringify(subs.filter((s) => !gone.includes(s.endpoint))));
  return ok;
}
