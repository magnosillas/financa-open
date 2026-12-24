import { resumoDoDia, widgetBlocks } from "@/lib/hoje";
import { withTenant } from "@/lib/tenant";
import { loadAlerts, loadView, PAGE_KEYS } from "@/lib/view";
import { derived } from "@/lib/derived";
import { kvPrefetch, kvRequest, kvStats, VAULT_KEY } from "@/lib/kv";
import { SYNC_KEY } from "@/lib/shell";
import { readSyncState } from "@/lib/store";
import { syncAll } from "@/lib/sync";
import { today } from "@/lib/analytics";
import { ownerOfWidgetToken } from "@/lib/widget";
import { vaultStatus } from "@/lib/vault";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Com ?sync=1 (o app do celular, em segundo plano) confere a Pluggy se a última conferência tem mais de 3 horas. */
const STALE_MS = 3 * 60 * 60 * 1000;

const headers = { "Cache-Control": "no-store" };

/** Não deu para ler os dados agora (banco fora, cota). O app do celular mantém o último resumo. */
const down = (e: unknown) => {
  console.error("widget:", (e as Error)?.message);
  return Response.json({ error: "Não consegui ler os dados agora. Tente de novo mais tarde." }, { status: 503, headers });
};

/** Resposta pronta guardada no banco (lib/derived.ts): o widget chama o dia inteiro e só refaz a conta se algum dado mudou. */
const CACHE_KEY = "widget-cache.json";

async function compute(protectedData: boolean) {
  const loaded = await loadView();
  if (!loaded) return null;
  // Com senha própria o servidor não manda e-mail nem push (não tem a chave): o app do celular cria as notificações.
  const alerts = protectedData ? (await loadAlerts(loaded, today().slice(0, 7))).open.filter((a) => a.level !== "info").map((a) => ({ id: a.id, level: a.level, text: a.text })) : [];
  return { ...resumoDoDia(loaded), protectedData, alerts };
}

/**
 * Só leitura, para o widget do Android. Não passa pelo Access (o proxy deixa passar este caminho): a porta é o token
 * no header Authorization. Devolve o mínimo: saldo total, gastos de hoje e ontem, as 5 últimas compras do dia (com de onde saíram) e o saldo por banco e de quando são os dados.
 */
export async function GET(req: Request) {
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  let email: string | null;
  try {
    email = await ownerOfWidgetToken(token);
  } catch (e) {
    return down(e); // banco fora não é token inválido: um 401 aqui faria a pessoa trocar um token que está certo
  }
  if (!email) return new Response("Não autorizado.", { status: 401, headers });
  let failure: unknown;
  const out = await withTenant(email, () => kvRequest(async () => {
    await kvPrefetch([VAULT_KEY, SYNC_KEY, CACHE_KEY], PAGE_KEYS);
    // Com senha própria, o app manda a chave no header x-data-key; sem ela não há como abrir os dados.
    const status = await vaultStatus();
    if (status === "locked" || status === "setup") return "locked" as const;
    if (new URL(req.url).searchParams.get("sync") === "1") {
      const last = await readSyncState().catch(() => null);
      if (!last || Date.now() - Date.parse(last.checkedAt) > STALE_MS) await syncAll({ ifChanged: true }).catch(() => null);
    }
    const res = await derived(CACHE_KEY, PAGE_KEYS, `${today()}|${status}`, () => compute(status === "open"));
    console.log(`perf: widget ${kvStats()}`);
    return res;
  })).catch((e) => { failure = e; return null; });
  if (failure) return down(failure);
  if (out === "locked") return Response.json({ error: "Dados protegidos por senha: abra o link de configuração de novo em Minha conta." }, { status: 423, headers });
  if (!out) return Response.json({ error: "Sem dados ainda. Sincronize no app." }, { status: 404, headers });
  return Response.json({ date: out.date, dataAt: out.dataAt, blocks: widgetBlocks(out), protected: out.protectedData, alerts: out.alerts }, { headers });
}
