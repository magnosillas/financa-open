import { ManageForms, SetupForm, UnlockForm } from "@/components/Vault";
import { MIN_PASSWORD, vaultStatus } from "@/lib/vault";

export const dynamic = "force-dynamic";

export default async function Protecao() {
  const status = await vaultStatus();
  return (
    <section className="card" style={{ maxWidth: 520, margin: "0 auto" }}>
      {status === "locked" ? <UnlockForm /> : status === "open" ? <ManageForms min={MIN_PASSWORD} /> : status === "off" ? <p>A proteção por senha vale só na versão da nuvem, com várias pessoas.</p> : <SetupForm min={MIN_PASSWORD} />}
    </section>
  );
}
