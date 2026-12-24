"use client";
import {
  CalendarCheck, CalendarDays, ChartColumn, ChevronLeft, ChevronRight, CreditCard, Flag, Landmark, LayoutDashboard, List, Menu, MessageCircle, Moon, PanelLeft,
  PiggyBank, SlidersHorizontal, Sun, Target, User,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { monthLabel } from "@/lib/analytics";
import Drawer from "./Drawer";
import PrivacyToggle from "./PrivacyToggle";
import SyncButton from "./SyncButton";

const PAGES = [
  ["/", "Visão geral", LayoutDashboard],
  ["/hoje", "Hoje", CalendarCheck],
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

const TABS = ["/", "/transacoes", "/assistente", "/faturas"];
const tabPages = TABS.map((t) => PAGES.find(([p]) => p === t)!);
const morePages = PAGES.filter(([p]) => !TABS.includes(p));

type Props = { mini: boolean; alerts: number; hidden: boolean; light: boolean; syncedAt: number | null; bankDates: string };

const setCookie = (k: string, v: string) => (document.cookie = `${k}=${v}; path=/; max-age=31536000; samesite=lax`);

export default function Nav({ mini, alerts, hidden, light, syncedAt, bankDates }: Props) {
  const path = usePathname();
  const mes = useSearchParams().get("mes");
  const [more, setMore] = useState(false);
  // Tema e menu mudam só no navegador; o servidor lê os cookies na próxima carga, sem refazer a página agora.
  const [lightNow, setLight] = useState(light);
  const [miniNow, setMini] = useState(mini);
  useEffect(() => setLight(light), [light]);
  useEffect(() => setMini(mini), [mini]);
  // A cor da barra do celular volta à da última carga ao trocar de tela: acerta de novo.
  useEffect(() => document.querySelector('meta[name="theme-color"]')?.setAttribute("content", lightNow ? "#f6f6f7" : "#141415"), [lightNow, path]);
  const toggleTheme = () => {
    const next = !lightNow;
    setLight(next);
    document.documentElement.dataset.theme = next ? "light" : "dark";
    setCookie("theme", next ? "light" : "dark");
  };
  const toggleNav = () => {
    const next = !miniNow;
    setMini(next);
    document.querySelector(".shell")?.setAttribute("data-mini", String(next));
    setCookie("nav", next ? "mini" : "full");
  };
  const href = (p: string) => (mes ? `${p}?mes=${mes}` : p);
  const badge = alerts > 0 && <span className="badge" aria-label={`${alerts} avisos neste mês`}>{alerts}</span>;

  const link = ([p, label, Icon]: (typeof PAGES)[number]) => (
    <Link key={p} href={href(p)} aria-current={path === p ? "page" : undefined} title={miniNow ? label : undefined} onClick={() => setMore(false)}>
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
        title={lightNow ? "Tema escuro" : "Tema claro"}
        onClick={toggleTheme}
      >
        {lightNow ? <Moon size={19} aria-hidden="true" /> : <Sun size={19} aria-hidden="true" />}
        <span className="label">{lightNow ? "Tema escuro" : "Tema claro"}</span>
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
            aria-label={miniNow ? "Abrir menu" : "Recolher menu"}
            onClick={toggleNav}
          >
            <PanelLeft size={19} />
          </button>
        </div>
        <nav className="nav" aria-label="Principal">{PAGES.map(link)}</nav>
        <div className="tools">{tools}</div>
      </aside>

      <nav className="tabbar" aria-label="Principal">
        {tabPages.map(([p, label, Icon]) => (
          <Link key={p} href={href(p)} aria-current={path === p ? "page" : undefined}>
            <span className="ico"><Icon size={24} aria-hidden="true" />{p === "/" && badge}</span>
            {p === "/" ? "Início" : label}
          </Link>
        ))}
        <button onClick={() => setMore(true)} aria-haspopup="dialog" aria-current={morePages.some(([p]) => p === path) ? "page" : undefined}>
          <span className="ico"><Menu size={24} aria-hidden="true" /></span>
          Mais
        </button>
      </nav>
      <Drawer open={more} onClose={() => setMore(false)} title="Mais">
        <div className="side sheet" style={{ position: "static", height: "auto", padding: 0 }}>
          <nav className="nav" aria-label="Outras telas">{morePages.map(link)}</nav>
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
  const [pending, go0] = useTransition();
  const [shown, setShown] = useState(selected);
  useEffect(() => setShown(selected), [selected]);
  const i = months.indexOf(shown);

  // O mês muda na tela na hora; a página nova chega em seguida.
  function go(m: string) {
    const p = new URLSearchParams(params);
    p.set("mes", m);
    p.delete("todos");
    setShown(m);
    go0(() => router.push(`${path}?${p}`));
  }

  return (
    <div className="monthbar" aria-busy={pending} style={pending ? { opacity: 0.7 } : undefined}>
      <button className="icon" aria-label="Mês anterior" disabled={i <= 0} onClick={() => go(months[i - 1])}><ChevronLeft size={20} /></button>
      <select aria-label="Mês" value={shown} onChange={(e) => go(e.target.value)}>
        {[...months].reverse().map((m) => (
          <option key={m} value={m}>{monthLabel(m)}{m === current && m !== shown ? " (atual)" : ""}</option>
        ))}
      </select>
      <button className="icon" aria-label="Próximo mês" disabled={i >= months.length - 1} onClick={() => go(months[i + 1])}><ChevronRight size={20} /></button>
      {shown !== current && <button className="ghost" onClick={() => go(current)}>Mês atual</button>}
    </div>
  );
}
