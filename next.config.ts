import type { NextConfig } from "next";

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
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;
