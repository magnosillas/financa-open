import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O SDK da Pluggy usa módulos do Node (got); deixa ele fora do bundle do servidor.
  serverExternalPackages: ["pluggy-sdk"],
};

export default nextConfig;
