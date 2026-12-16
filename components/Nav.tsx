"use client";
import {
  CalendarDays, ChartColumn, ChevronLeft, ChevronRight, CreditCard, Flag, Landmark, LayoutDashboard, List, Menu, MessageCircle, Moon, PanelLeft,
  PiggyBank, SlidersHorizontal, Sun, Target, User,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { monthLabel } from "@/lib/analytics";
import Drawer from "./Drawer";
import PrivacyToggle from "./PrivacyToggle";
import SyncButton from "./SyncButton";

const PAGES = [
  ["/", "Visão geral", LayoutDashboard],
  ["/transacoes", "Transações", List],
  ["/faturas", "Faturas", CreditCard],
  ["/orcamento", "Orçamento", Target],
  ["/metas", "Metas", Flag],
  ["/agenda", "Agenda", CalendarDays],
  ["/relatorios", "Relatórios", ChartColumn],
  ["/contas", "Contas e cartões", Landmark],
  ["/investimentos", "Investimentos e dívidas", PiggyBank],
  ["/regras", "Regras e extratos", SlidersHorizontal],
  ["/assistente", "Assistente", MessageCircle],
  ["/conta", "Minha conta", User],
] as const;

type Props = { mini: boolean; alerts: number; hidden: boolean; light: boolean; syncedAt: number | null; bankDates: string };

const setCookie = (k: string, v: string) => (document.cookie = `${k}=${v}; path=/; max-age=31536000; samesite=lax`);

export default function Nav({ mini, alerts, hidden, light, syncedAt, bankDates }: Props) {
  const path = usePathname();
  const router = useRouter();
  const mes = useSearchParams().get("mes");
  const [more, setMore] = useState(false);
  const href = (p: string) => (mes ? `${p}?mes=${mes}` : p);
  const badge = alerts > 0 && <span className="badge" aria-label={`${alerts} avisos neste mês`}>{alerts}</span>;

  const link = ([p, label, Icon]: (typeof PAGES)[number]) => (
    <Link key={p} href={href(p)} aria-current={path === p ? "page" : undefined} title={mini ? label : undefined} onClick={() => setMore(false)}>
      <Icon size={19} aria-hidden="true" />
      <span className="label">{label}</span>
      {p === "/" && badge}
    </Link>
  );
  const tools = (
    <>
      <PrivacyToggle hidden={hidden} />
      <button
        className="tool"
        title={light ? "Tema escuro" : "Tema claro"}
        onClick={() => {
          setCookie("theme", light ? "dark" : "light");
          router.refresh();
        }}
      >
        {light ? <Moon size={19} aria-hidden="true" /> : <Sun size={19} aria-hidden="true" />}
        <span className="label">{light ? "Tema escuro" : "Tema claro"}</span>
      </button>
      <SyncButton syncedAt={syncedAt} bankDates={bankDates} />
    </>
  );

  return (
    <>
      <aside className="side">
        <div className="brand">
          <span>Minhas finanças</span>
          <button
            className="icon"
            aria-label={mini ? "Abrir menu" : "Recolher menu"}
            onClick={() => {
              setCookie("nav", mini ? "full" : "mini");
              router.refresh();
            }}
          >
            <PanelLeft size={19} />
          </button>
        </div>
        <nav className="nav" aria-label="Principal">{PAGES.map(link)}</nav>
        <div className="tools">{tools}</div>
      </aside>

      <nav className="tabbar" aria-label="Principal">
        {PAGES.slice(0, 4).map(([p, label, Icon]) => (
          <Link key={p} href={href(p)} aria-current={path === p ? "page" : undefined}>
            <Icon size={21} aria-hidden="true" />
            {p === "/" ? "Início" : label}
            {p === "/" && badge}
          </Link>
        ))}
        <button onClick={() => setMore(true)} aria-haspopup="dialog" aria-current={PAGES.slice(4).some(([p]) => p === path) ? "page" : undefined}>
          <Menu size={21} aria-hidden="true" />
          Mais
        </button>
      </nav>
      <Drawer open={more} onClose={() => setMore(false)} title="Mais">
        <div className="side" style={{ position: "static", height: "auto", padding: 0 }}>
          <nav className="nav" aria-label="Outras telas">{PAGES.slice(4).map(link)}</nav>
          <div className="tools">{tools}</div>
        </div>
      </Drawer>
    </>
  );
}

/** Seletor de mês de todas as telas: guarda a escolha em ?mes=YYYY-MM. */
export function MonthBar({ months, current }: { months: string[]; current: string }) {
  const path = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const mes = params.get("mes") ?? "";
  const selected = months.includes(mes) ? mes : current;
  const i = months.indexOf(selected);

  function go(m: string) {
    const p = new URLSearchParams(params);
    p.set("mes", m);
    p.delete("todos");
    router.push(`${path}?${p}`);
  }

  return (
    <div className="monthbar">
      <button className="icon" aria-label="Mês anterior" disabled={i <= 0} onClick={() => go(months[i - 1])}><ChevronLeft size={20} /></button>
      <select aria-label="Mês" value={selected} onChange={(e) => go(e.target.value)}>
        {[...months].reverse().map((m) => (
          <option key={m} value={m}>{monthLabel(m)}{m === current && m !== selected ? " (atual)" : ""}</option>
        ))}
      </select>
      <button className="icon" aria-label="Próximo mês" disabled={i >= months.length - 1} onClick={() => go(months[i + 1])}><ChevronRight size={20} /></button>
      {selected !== current && <button className="ghost" onClick={() => go(current)}>Mês atual</button>}
    </div>
  );
}
