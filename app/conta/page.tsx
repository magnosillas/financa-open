import { me, readUsers } from "@/lib/accounts";
import { credentials } from "@/lib/pluggy";
import { readRawSnapshot } from "@/lib/store";
import { withTenant } from "@/lib/tenant";
import InstallHint from "@/components/InstallHint";
import PushToggle from "@/components/PushToggle";
import { vapidPublicKey } from "@/lib/push";
import { ActionForm } from "@/components/Toaster";
import { dropUser, inviteUser, toggleAdmin, removePluggy, savePluggy, testMail } from "./actions";

export const dynamic = "force-dynamic";

export default async function Conta() {
  const vapid = await vapidPublicKey().catch(() => null);
  const who = await me();
  const creds = await credentials();
  const users = who.admin ? await readUsers() : [];
  // Só o estado da sincronização (quando e quanto), nunca o conteúdo dos dados de ninguém.
  const status = new Map(await Promise.all(users.map(async (u) => {
    const snap = await withTenant(u.email, readRawSnapshot).catch(() => null);
    return [u.email, snap ? `sincronizado em ${new Date(snap.syncedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "ainda não sincronizou"] as const;
  })));
  return (
    <>
      <h1>Minha conta</h1>
      <p className="muted">Entrou como {who.email === "default" ? "dono deste computador" : who.email}{who.admin && " (administrador)"}. {who.email !== "default" && <a href="/cdn-cgi/access/logout"><u>Sair</u></a>}</p>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Credenciais da Pluggy</h2>
        <p className="muted">Ficam criptografadas no banco e só o seu usuário as usa. Pegue em <a href="https://dashboard.pluggy.ai" target="_blank" rel="noreferrer"><u>dashboard.pluggy.ai</u></a>, na sua aplicação. {creds ? `Cadastradas: ${creds.itemIds.length} item(ns).` : "Ainda não cadastradas."}</p>
        <ActionForm action={savePluggy} done="Credenciais salvas" fail="A Pluggy não aceitou essas credenciais.">
          <p><label className="field">Client ID<input name="clientId" placeholder="Client ID" defaultValue={creds?.clientId} required autoComplete="off" /></label></p>
          <p><label className="field">Client Secret<input name="clientSecret" type="password" placeholder={creds ? "Deixe vazio para manter o atual" : "Client Secret"} autoComplete="off" /></label></p>
          <p><label className="field">IDs dos itens (separados por vírgula)<input name="itemIds" placeholder="id1, id2" defaultValue={creds?.itemIds.join(", ")} required autoComplete="off" /></label></p>
          <button>Salvar e testar</button>
        </ActionForm>
        {creds && <ActionForm action={removePluggy} done="Credenciais removidas"><button className="ghost">Remover credenciais</button></ActionForm>}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Instalar no celular</h2>
        <InstallHint />
      </section>

      {vapid && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h2>Notificações no celular</h2>
          <p className="muted">Os avisos (fatura vencendo, orçamento estourando, conta fixa cobrando) chegam como notificação neste aparelho, além do e-mail. Ative em cada aparelho que quiser.</p>
          <PushToggle publicKey={vapid} />
        </section>
      )}

      {who.admin && (
        <section className="card">
          <h2>Pessoas com acesso</h2>
          <p className="muted">Cada pessoa entra com a própria conta Google e vê só os próprios dados. Quem não está na lista é barrado.</p>
          {users.map((u) => (
            <div className="line" key={u.email} style={{ alignItems: "center" }}>
              <span>{u.email}<br /><small className="muted">{u.role === "admin" ? "administrador" : "usuário"} · {status.get(u.email)}</small></span>
              <span style={{ display: "flex", gap: 8 }}>
              {u.email !== who.email && <ActionForm action={toggleAdmin} done="Papel alterado"><input type="hidden" name="email" value={u.email} /><input type="hidden" name="role" value={u.role} /><button className="ghost">{u.role === "admin" ? "Tirar admin" : "Tornar admin"}</button></ActionForm>}
              <ActionForm action={dropUser} done="Removido"><input type="hidden" name="email" value={u.email} /><button className="ghost">Remover</button></ActionForm>
              </span>
            </div>
          ))}
          <ActionForm action={inviteUser} done="Liberado" fail="E-mail inválido.">
            <p><input name="email" type="email" placeholder="email@gmail.com" required /></p>
            <p><label><input type="checkbox" name="admin" /> também administrador</label></p>
            <button>Liberar acesso</button>
          </ActionForm>
          <p className="muted"><small>E-mail de aviso: {process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS ? "configurado" : "não configurado (convites só liberam o acesso)"}.</small></p>
          <ActionForm action={testMail} done="E-mail de teste enviado para você" fail="Não enviou: confira SMTP_USER, SMTP_PASS e SMTP_HOST."><button className="ghost">Enviar e-mail de teste</button></ActionForm>
        </section>
      )}
    </>
  );
}
