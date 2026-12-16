"use client";
import { useEffect, useState } from "react";
import { subscribePush, testPush, unsubscribePush } from "@/app/conta/actions";
import { toast } from "./Toaster";

const toKey = (b64: string) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Liga ou desliga as notificações neste aparelho. No iPhone só funciona com o app instalado na tela inicial. */
export default function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<"loading" | "unsupported" | "off" | "on" | "denied">("loading");

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    navigator.serviceWorker.register("/sw.js").then((r) => r.pushManager.getSubscription()).then((s) => setState(s ? "on" : "off"), () => setState("unsupported"));
  }, []);

  async function enable() {
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
      await subscribePush(JSON.stringify(sub));
      setState("on");
      toast("Notificações ativadas neste aparelho");
    } catch (e) {
      toast((e as Error).message || "Não consegui ativar", true);
    }
  }
  async function disable() {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) {
      await unsubscribePush(sub.endpoint).catch(() => {});
      await sub.unsubscribe();
    }
    setState("off");
    toast("Notificações desligadas neste aparelho");
  }

  if (state === "loading") return null;
  if (state === "unsupported") return <p className="muted">Este navegador não oferece notificações. No iPhone, instale o app na tela inicial primeiro (Compartilhar, Adicionar à Tela de Início).</p>;
  if (state === "denied") return <p className="muted">As notificações estão bloqueadas neste navegador. Libere nas configurações do site e volte aqui.</p>;
  return state === "on" ? (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="ghost" onClick={() => testPush().then(() => toast("Teste enviado"), (e) => toast((e as Error).message, true))}>Enviar um teste</button>
      <button className="ghost" onClick={disable}>Desligar neste aparelho</button>
    </div>
  ) : <button onClick={enable}>Ativar notificações neste aparelho</button>;
}
