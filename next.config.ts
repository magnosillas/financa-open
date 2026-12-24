import type { NextConfig } from "next";

// Só o próprio site e a Pluggy (janela de conectar banco) carregam código, telas e dados. Sem iframe de terceiros, <base> ou <object>.
// 'unsafe-inline' em script-src: o Next põe scripts dentro da página; sem ele seria preciso um nonce por pedido.
const CSP = [
  "default-src 'self'",
  // O modo de desenvolvimento do React usa eval; em produção não.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://*.pluggy.ai`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.pluggy.ai",
  "frame-src https://*.pluggy.ai",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // O SDK da Pluggy usa módulos do Node (got); deixa ele fora do bundle do servidor.
  serverExternalPackages: ["pluggy-sdk"],
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "Content-Security-Policy", value: CSP },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;
