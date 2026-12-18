"use client";
import { useEffect, useState } from "react";

type Toast = { text: string; error?: boolean };
export const toast = (text: string, error = false) => window.dispatchEvent(new CustomEvent<Toast>("toast", { detail: { text, error } }));

export default function Toaster() {
  const [item, setItem] = useState<Toast | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (e: Event) => {
      setItem((e as CustomEvent<Toast>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setItem(null), 4500);
    };
    window.addEventListener("toast", show);
    return () => {
      window.removeEventListener("toast", show);
      clearTimeout(timer);
    };
  }, []);
  // A região fica sempre no HTML para o leitor de tela já a estar observando quando o aviso entra; erro interrompe (alert).
  return (
    <div aria-live="polite" aria-atomic="true">
      {item && <div className={`toast ${item.error ? "error" : ""}`} role={item.error ? "alert" : undefined}>{item.text}</div>}
    </div>
  );
}

/** Formulário de server action que avisa quando terminou. */
export function ActionForm({ action, done, fail = "Não consegui salvar. Tente de novo.", ...props }: { action: (f: FormData) => Promise<void>; done: string; fail?: string } & Omit<React.ComponentProps<"form">, "action">) {
  return (
    <form
      {...props}
      action={async (f) => {
        try {
          await action(f);
          toast(done);
        } catch {
          toast(fail, true);
        }
      }}
    />
  );
}
