import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Lock } from "lucide-react";
import { loadAlerts, loadView, PAGE_KEYS } from "@/lib/view";
import { addMonths, bankDates, monthKey, today } from "@/lib/analytics";
import { billMonth } from "@/lib/bills";
import { privacy } from "@/lib/privacy";
import Nav, { MonthBar } from "@/components/Nav";
import ScopeToggle from "@/components/ScopeToggle";
import { me } from "@/lib/accounts";
import { vaultStatus } from "@/lib/vault";
import { kvPrefetch, queryCount, queryMs } from "@/lib/kv";
import Toaster from "@/components/Toaster";
import "./globals.css";

const ui = Figtree({ subsets: ["latin"], variable: "--font-ui" });
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Minhas Finanças",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Finanças", statusBarStyle: "black-translucent" },
};
export async function generateViewport(): Promise<Viewport> {
  const light = (await cookies()).get("theme")?.value === "light";
  return { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: light ? "#f6f6f7" : "#141415" };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const who = await me();
  if (!who.allowed)
    return (
      <html lang="pt-BR" className={`${ui.variable} ${display.variable}`}><body>
        <main className="denied card">
          <h1>Sem acesso</h1>
          <p><b>{who.email}</b> não está na lista de pessoas liberadas.</p>
          <p className="muted">Peça ao administrador para liberar este e-mail, ou entre com outra conta.</p>
          <a className="denied-btn" href="/cdn-cgi/access/logout">Sair e trocar de conta</a>
        </main>
      </body></html>
    );
  await kvPrefetch(PAGE_KEYS); // uma consulta só para tudo o que a tela vai ler
  const t0 = Date.now();
  // Dados com senha própria: sem a chave nada abre, então só a tela de senha aparece.
  const vault = await vaultStatus();
  const t1 = Date.now();
  if (vault === "setup" || vault === "locked") {
    if ((await headers()).get("x-pathname") !== "/protecao") redirect("/protecao");
    return (
      <html lang="pt-BR" className={`${ui.variable} ${display.variable}`}><body>
        <main className="denied">{children}</main>
        <Toaster />
      </body></html>
    );
  }
  const loaded = await loadView();
  const t2 = Date.now();
  const snap = loaded?.s;
  const { hidden } = await privacy();
  const jar = await cookies();
  const light = jar.get("theme")?.value === "light";
  const mini = jar.get("nav")?.value === "mini";
  const current = monthKey(today());
  const alerts = loaded ? (await loadAlerts(loaded, current)).open.length : 0;
  const t3 = Date.now();
  // Medida de desempenho: aparece nos logs da Vercel (busque por "perf:").
  console.log(`perf: layout dados=${Date.now() - t0}ms consultas=${queryCount()} banco=${queryMs()}ms cofre=${t1 - t0}ms leitura=${t2 - t1}ms avisos=${t3 - t2}ms transacoes=${snap?.transactions.length ?? 0}`);
  const keys = snap
    ? [
        current,
        ...snap.transactions.flatMap((t) => [monthKey(t.date), billMonth(snap, t) ?? current]),
        ...Object.values(snap.bills).flat().map((b) => monthKey(b.dueDate)),
      ].sort()
    : [current];
  const months: string[] = [];
  for (let m = keys[0]; m <= keys[keys.length - 1]; m = addMonths(m, 1)) months.push(m);
  return (
    <html lang="pt-BR" data-theme={light ? "light" : "dark"} className={`${ui.variable} ${display.variable}`} suppressHydrationWarning>
      <head><link rel="manifest" href="/pwa.webmanifest" crossOrigin="use-credentials" /></head>
      <body suppressHydrationWarning>
        <div className="shell" data-mini={mini}>
          <Suspense>
            <Nav mini={mini} alerts={alerts} hidden={hidden} light={light} syncedAt={snap ? Date.parse(snap.syncedAt) : null} bankDates={snap ? bankDates(snap) : ""} />
          </Suspense>
          <main>
            {vault === "optional" && <a className="vault-banner" href="/protecao"><Lock size={16} aria-hidden="true" /> Proteger meus dados com uma senha só minha (nem o administrador do app consegue abrir)</a>}
            {loaded && (
              <div className="topbar">
                <Suspense>
                  <MonthBar months={months} current={current} />
                </Suspense>
                {loaded.split && <ScopeToggle mine={loaded.mine} />}
              </div>
            )}
            {children}
          </main>
        </div>
        <Toaster />
      </body>
    </html>
  );
}
