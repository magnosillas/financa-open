"use client";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

export default function PrivacyToggle({ hidden }: { hidden: boolean }) {
  const router = useRouter();
  const [, bg] = useTransition();
  const [on, setOn] = useState(hidden); // troca o botão na hora; os valores mudam quando a página nova chega
  useEffect(() => setOn(hidden), [hidden]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.code === "KeyH" && !typing) toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function toggle() {
    setOn(!on);
    document.cookie = `privacy=${on ? "off" : "on"}; path=/; max-age=31536000; samesite=lax`;
    bg(() => router.refresh());
  }

  return (
    <button className="tool" onClick={toggle} aria-pressed={on} title="Modo demonstração (Shift+H)">
      {on ? <Eye size={19} aria-hidden="true" /> : <EyeOff size={19} aria-hidden="true" />}
      <span className="label">{on ? "Mostrar valores" : "Esconder valores"}</span>
    </button>
  );
}
