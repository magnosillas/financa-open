"use client";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function PrivacyToggle({ hidden }: { hidden: boolean }) {
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.code === "KeyH" && !typing) toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function toggle() {
    document.cookie = `privacy=${hidden ? "off" : "on"}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  return (
    <button className="tool" onClick={toggle} aria-pressed={hidden} title="Modo demonstração (Shift+H)">
      {hidden ? <Eye size={19} aria-hidden="true" /> : <EyeOff size={19} aria-hidden="true" />}
      <span className="label">{hidden ? "Mostrar valores" : "Esconder valores"}</span>
    </button>
  );
}
