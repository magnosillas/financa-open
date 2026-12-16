import "server-only";
import { PluggyClient } from "pluggy-sdk";

let client: PluggyClient | null = null;

/**
 * Cliente da Pluggy. Ele troca CLIENT_ID + CLIENT_SECRET por uma API key
 * (POST /auth, válida por 2h) e renova sozinho quando expira.
 * Só roda no servidor: o secret nunca vai pro navegador.
 */
export function pluggy(): PluggyClient {
  if (client) return client;
  const clientId = process.env.PLUGGY_CLIENT_ID;
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Faltam PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local",
    );
  }
  client = new PluggyClient({ clientId, clientSecret });
  return client;
}

export function itemIds(): string[] {
  return (process.env.PLUGGY_ITEM_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
