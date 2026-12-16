import Link from "next/link";
import { credentials } from "@/lib/pluggy";

export default async function Empty() {
  const has = !!(await credentials());
  return (
    <div className="card empty">
      <h1>Nenhum dado ainda</h1>
      {has ? (
        <p>Suas credenciais da Pluggy já estão cadastradas. Clique em <b>Sincronizar</b> no menu para trazer as contas.</p>
      ) : (
        <>
          <p>Passo 1 de 2: cadastre suas credenciais da Pluggy (Client ID, Secret e IDs dos itens).</p>
          <p><Link href="/conta"><b>Ir para Minha conta</b></Link></p>
          <p className="muted">Passo 2 de 2: clique em <b>Sincronizar</b> no menu.</p>
        </>
      )}
    </div>
  );
}
