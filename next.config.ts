import type { NextConfig } from "next";

// Diretivas que não quebram nada e valem já: sem iframe de terceiros, sem <base>/<object>, formulários só para o próprio site.
const CSP_BASE = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";
// Política completa: em modo "só relatar" até ser validada no navegador (Pluggy Connect, PWA e push usam origens extras).
// Quando o console do navegador não mostrar mais violações, troque a chave por "Content-Security-Policy".
const CSP_FULL = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://*.pluggy.ai",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.pluggy.ai",
  "frame-src https://*.pluggy.ai",
  "worker-src 'self'",
  "manifest-src 'self'",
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
        { key: "Content-Security-Policy", value: CSP_BASE },
        { key: "Content-Security-Policy-Report-Only", value: CSP_FULL },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;
