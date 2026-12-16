import type { MetadataRoute } from "next";

// App privado: nada para indexar.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
