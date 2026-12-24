import { resumoDoDia, widgetBlocks } from "@/lib/hoje";
import { withTenant } from "@/lib/tenant";
import { loadAlerts, loadView } from "@/lib/view";
import { kvGet, kvPut } from "@/lib/kv";
import { syncAll } from "@/lib/sync";
import { today } from "@/lib/analytics";
import { ownerOfWidgetToken } from "@/lib/widget";
import { vaultStatus } from "@/lib/vault";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Com ?sync=1 (o app do celular, em segundo plano) atualiza da Pluggy se os dados têm mais de 3 horas. */
const STALE_MS = 3 * 60 * 60 * 1000;

const headers = { "Cache-Control": "no-store" };

/**
 * Resposta pronta guardada no banco (chave pequena). O widget chama a cada ~30 min; sem isto, cada chamada lia e
 * processava o snapshot inteiro (vários MB) e mantinha o computador do Neon ligado, o que estourou a cota do plano
 * grátis. Vale para o mesmo dia; a sincronização com os bancos continua pela idade de syncedAt.
 */
const CACHE_KEY = "widget-cache.json";
const CACHE_MS = 2 * 60 * 60 * 1000;
type Out = NonNullable<Awaited<ReturnType<typeof compute>>>;
type Cached = { computedAt: number; date: string; syncedAt: string; out: Out };

async function readCache(): Promise<Cached | null> {
  try {
    const raw = await kvGet(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

async function compute() {
  const loaded = await loadView();
  if (!loaded) return null;
  // Com senha própria o servidor não manda e-mail nem push (não tem a chave): o app do celular cria as notificações.
  const protectedData = (await vaultStatus()) === "open";
  const alerts = protectedData ? (await loadAlerts(loaded, today().slice(0, 7))).open.filter((a) => a.level !== "info").map((a) => ({ id: a.id, level: a.level, text: a.text })) : [];
  return { ...resumoDoDia(loaded), protectedData, alerts, syncedAt: loaded.s.syncedAt };
}

/**
 * Só leitura, para o widget do Android. Não passa pelo Access (o proxy deixa passar este caminho): a porta é o token
 * no header Authorization. Devolve o mínimo: saldo total, gastos de hoje e ontem, as 5 últimas compras do dia (com de onde saíram) e o saldo por banco e de quando são os dados.
 */
export async function GET(req: Request) {
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const email = await ownerOfWidgetToken(token).catch(() => null);
  if (!email) return new Response("Não autorizado.", { status: 401, headers });
  const out = await withTenant(email, async () => {
    // Com senha própria, o app manda a chave no header x-data-key; sem ela não há como abrir os dados.
    if (["locked", "setup"].includes(await vaultStatus())) return "locked" as const;
    const wantSync = new URL(req.url).searchParams.get("sync") === "1";
    const cached = await readCache();
    const fresh = cached && cached.date === today() && Date.now() - cached.computedAt < CACHE_MS;
    const stale = !cached || Date.now() - Date.parse(cached.syncedAt) > STALE_MS;
    if (fresh && !(wantSync && stale)) return cached.out;
    if (wantSync && stale) await syncAll().catch(() => null);
    const out = await compute();
    if (out) await kvPut(CACHE_KEY, JSON.stringify({ computedAt: Date.now(), date: today(), syncedAt: out.syncedAt, out } satisfies Cached)).catch(() => null);
    return out;
  }).catch(() => null);
  if (out === "locked") return Response.json({ error: "Dados protegidos por senha: abra o link de configuração de novo em Minha conta." }, { status: 423, headers });
  if (!out) return Response.json({ error: "Sem dados ainda. Sincronize no app." }, { status: 404, headers });
  return Response.json({ date: out.date, dataAt: out.dataAt, blocks: widgetBlocks(out), protected: out.protectedData, alerts: out.alerts }, { headers });
}
