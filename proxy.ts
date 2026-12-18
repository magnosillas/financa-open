import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Na nuvem o app só abre para quem passou pelo Cloudflare Access: confere a assinatura do JWT que ele manda.
 * Sem CF_ACCESS_TEAM_DOMAIN/CF_ACCESS_AUD o app roda aberto (PC, Tailscale), exceto na Vercel, onde fecha tudo.
 */
const team = process.env.CF_ACCESS_TEAM_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/$/, "");
const aud = process.env.CF_ACCESS_AUD;
const keys = team ? createRemoteJWKSet(new URL(process.env.CF_ACCESS_JWKS_URL ?? `https://${team}/cdn-cgi/access/certs`)) : null;

// Mesmo nome de lib/tenant.ts (que é server-only e não entra aqui).
const EMAIL_HEADER = "x-tenant-email";

export async function proxy(req: NextRequest) {
  // O cron da Vercel não passa pelo Cloudflare; a rota confere o CRON_SECRET por conta própria.
  // O header do e-mail só vale se nascer aqui: o que o cliente mandar é descartado.
  const forward = (email?: string) => {
    const h = new Headers(req.headers);
    if (email) h.set(EMAIL_HEADER, email);
    else h.delete(EMAIL_HEADER);
    h.set("x-pathname", req.nextUrl.pathname); // o layout usa para mandar quem está sem senha para /protecao
    return NextResponse.next({ request: { headers: h } });
  };
  // O widget do Android também não tem login do Google: a rota confere o token dele por conta própria (lib/widget.ts).
  if (req.nextUrl.pathname.startsWith("/api/cron/") || req.nextUrl.pathname === "/api/widget" || req.nextUrl.pathname === "/.well-known/assetlinks.json") return forward();
  if (!keys || !aud) return process.env.VERCEL ? new NextResponse("Acesso não configurado.", { status: 503 }) : forward();
  const token = req.headers.get("cf-access-jwt-assertion");
  if (!token) return new NextResponse("Acesso negado.", { status: 401 });
  try {
    const { payload } = await jwtVerify(token, keys, { audience: aud, issuer: `https://${team}` });
    // Token sem e-mail (service token) não identifica ninguém: sem dono, sem dados.
    if (typeof payload.email !== "string" || !payload.email) return new NextResponse("Acesso negado.", { status: 401 });
    return forward(payload.email.toLowerCase());
  } catch {
    return new NextResponse("Acesso negado.", { status: 401 });
  }
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon-|apple-icon|favicon).*)"] };
