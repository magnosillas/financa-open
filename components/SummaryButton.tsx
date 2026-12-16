"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SummaryButton({ month, again }: { month: string; again: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mes: month }) });
      if (!r.ok) throw new Error((await r.json()).error ?? r.statusText);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className={again ? "ghost" : undefined} onClick={run} disabled={busy}>
        {busy ? "Gerando, leva 1 a 2 min…" : again ? "Gerar de novo" : "Gerar resumo"}
      </button>
      {error && <div className="neg" role="alert">{error}</div>}
    </>
  );
}
