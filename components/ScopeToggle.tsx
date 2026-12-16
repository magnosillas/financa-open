"use client";
import { useRouter } from "next/navigation";

export default function ScopeToggle({ mine }: { mine: boolean }) {
  const router = useRouter();
  function set(scope: "mine" | "all") {
    document.cookie = `scope=${scope}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <div className="scope" role="group" aria-label="De quem são os gastos">
      <button aria-pressed={mine} onClick={() => set("mine")}><span className="long">Só meus gastos</span><span className="short">Meus</span></button>
      <button aria-pressed={!mine} onClick={() => set("all")}>Todos</button>
    </div>
  );
}
