"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

export default function ScopeToggle({ mine }: { mine: boolean }) {
  const router = useRouter();
  const [, bg] = useTransition();
  const [now, setNow] = useState(mine);
  useEffect(() => setNow(mine), [mine]);
  function set(scope: "mine" | "all") {
    setNow(scope === "mine");
    document.cookie = `scope=${scope}; path=/; max-age=31536000; samesite=lax`;
    bg(() => router.refresh());
  }
  return (
    <div className="scope" role="group" aria-label="De quem são os gastos">
      <button aria-pressed={now} onClick={() => set("mine")}><span className="long">Só meus gastos</span><span className="short">Meus</span></button>
      <button aria-pressed={!now} onClick={() => set("all")}>Todos</button>
    </div>
  );
}
