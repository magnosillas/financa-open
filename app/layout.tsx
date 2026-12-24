import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Lock } from "lucide-react";
import { PAGE_KEYS } from "@/lib/view";
import { loadShell, SHELL_KEY, SYNC_KEY } from "@/lib/shell";
import { monthKey, today } from "@/lib/analytics";
import { privacy } from "@/lib/privacy";
import Nav, { MonthBar } from "@/components/Nav";
import ScopeToggle from "@/components/ScopeToggle";
import { me } from "@/lib/accounts";
import { vaultStatus } from "@/lib/vault";
import { kvPrefetch, kvStats, VAULT_KEY } from "@/lib/kv";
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
  await kvPrefetch([VAULT_KEY, SYNC_KEY, SHELL_KEY], PAGE_KEYS); // uma consulta só, sem os dados pesados: quem precisa deles é a página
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
  const shell = await loadShell();
  const { hidden } = await privacy();
  const jar = await cookies();
  const light = jar.get("theme")?.value === "light";
  const mini = jar.get("nav")?.value === "mini";
  const current = monthKey(today());
  // Medida de desempenho: aparece nos logs da Vercel (busque por "perf:"). kb é o que veio do banco, que tem cota mensal.
  console.log(`perf: layout dados=${Date.now() - t0}ms ${kvStats()} cofre=${t1 - t0}ms transacoes=${shell?.transactions ?? 0}`);
  return (
    <html lang="pt-BR" data-theme={light ? "light" : "dark"} className={`${ui.variable} ${display.variable}`} suppressHydrationWarning>
      <head><link rel="manifest" href="/pwa.webmanifest" crossOrigin="use-credentials" /></head>
      <body suppressHydrationWarning>
        <div className="shell" data-mini={mini}>
          <Suspense>
            <Nav mini={mini} alerts={shell?.alerts ?? 0} hidden={hidden} light={light} syncedAt={shell ? Date.parse(shell.syncedAt) : null} bankDates={shell?.bankDates ?? ""} />
          </Suspense>
          <main>
            {vault === "optional" && <a className="vault-banner" href="/protecao"><Lock size={16} aria-hidden="true" /> Proteger meus dados com uma senha só minha (nem o administrador do app consegue abrir)</a>}
            {shell && (
              <div className="topbar">
                <Suspense>
                  <MonthBar months={shell.months} current={current} />
                </Suspense>
                {shell.split && <ScopeToggle mine={shell.mine} />}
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
