"use client";
import { ChevronDown, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

/** Filtro em forma de chip com menu; as opções são links, então o filtro fica na URL. A primeira opção é "todos": o X leva a ela. */
export default function FilterChip({ label, options, value }: { label: string; options: { value: string; label: string; href: string; icon?: React.ReactNode }[]; value: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (d?.open && (e instanceof KeyboardEvent ? e.key === "Escape" : !d.contains(e.target as Node))) d.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const current = value && options.find((o) => o.value === value)?.label;
  const menu = (
    <details className="menu" ref={ref}>
      <summary className={`chip ${current ? "on" : ""}`}>{current || label}<ChevronDown size={15} aria-hidden="true" /></summary>
      <div className="menu-pop">
        {options.map((o) => (
          <Link key={o.value} href={o.href} aria-current={o.value === value} onClick={() => ref.current && (ref.current.open = false)}>{o.icon}{o.label}</Link>
        ))}
      </div>
    </details>
  );
  if (!current) return menu;
  return (
    <span className="chip-x">
      {menu}
      <Link href={options[0].href} aria-label={`Tirar filtro ${current}`}><X size={16} aria-hidden="true" /></Link>
    </span>
  );
}
