/** Roda uma vez quando o servidor sobe: sincroniza a cada SYNC_INTERVAL_HOURS (6h) enquanto o app estiver ligado. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { syncAll } = await import("./lib/sync");
  const { withTenant } = await import("./lib/tenant");
  const { syncEveryHours } = await import("./lib/config");
  setInterval(
    () => withTenant("default", syncAll).catch((e) => console.error("Sincronização automática:", (e as Error).message)),
    syncEveryHours() * 60 * 60 * 1000,
  );
}
