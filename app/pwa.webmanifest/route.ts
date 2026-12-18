// Rota própria (e não app/manifest.ts) para o <link> levar crossOrigin="use-credentials" no layout:
// sem isso o navegador busca o manifest sem cookie e o Cloudflare Access responde com a tela de login.
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
      id: "/",
      name: "Minhas Finanças",
      short_name: "Finanças",
      lang: "pt-BR",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#141415",
      theme_color: "#141415",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
