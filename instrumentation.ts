/** Roda uma vez quando o servidor sobe: sincroniza a cada SYNC_INTERVAL_HOURS (6h) enquanto o app estiver ligado. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { syncAll } = await import("./lib/sync");
  const { syncEveryHours } = await import("./lib/config");
  setInterval(
    () => syncAll().catch((e) => console.error("Sincronização automática:", (e as Error).message)),
    syncEveryHours() * 60 * 60 * 1000,
  );
}
