import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Na nuvem o app só abre para quem passou pelo Cloudflare Access: confere a assinatura do JWT que ele manda.
 * Sem CF_ACCESS_TEAM_DOMAIN/CF_ACCESS_AUD o app roda aberto (PC, Tailscale), exceto na Vercel, onde fecha tudo.
 */
const team = process.env.CF_ACCESS_TEAM_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/$/, "");
const aud = process.env.CF_ACCESS_AUD;
const keys = team ? createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`)) : null;

export async function proxy(req: NextRequest) {
  // O cron da Vercel não passa pelo Cloudflare; a rota confere o CRON_SECRET por conta própria.
  if (req.nextUrl.pathname.startsWith("/api/cron/")) return NextResponse.next();
  if (!keys || !aud) return process.env.VERCEL ? new NextResponse("Acesso não configurado.", { status: 503 }) : NextResponse.next();
  const token = req.headers.get("cf-access-jwt-assertion");
  if (!token) return new NextResponse("Acesso negado.", { status: 401 });
  try {
    await jwtVerify(token, keys, { audience: aud, issuer: `https://${team}` });
    return NextResponse.next();
  } catch {
    return new NextResponse("Acesso negado.", { status: 401 });
  }
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon-|apple-icon|favicon).*)"] };
