"use client";
import { useEffect, useState } from "react";

type Prompt = Event & { prompt(): Promise<void> };

export default function InstallHint() {
  const [ev, setEv] = useState<Prompt | null>(null);
  const [mode, setMode] = useState<"ios" | "other" | "installed">("other");

  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone) setMode("installed");
    else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) setMode("ios");
    const on = (e: Event) => { e.preventDefault(); setEv(e as Prompt); };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);

  if (mode === "installed") return <p className="muted">Já está instalado neste aparelho.</p>;
  if (ev) return <button onClick={() => ev.prompt()}>Instalar o app</button>;
  return (
    <p className="muted">
      {mode === "ios"
        ? "No iPhone, abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”."
        : "No Android, abra o menu do Chrome (⋮) e escolha “Instalar app” ou “Adicionar à tela inicial”."}
    </p>
  );
}
