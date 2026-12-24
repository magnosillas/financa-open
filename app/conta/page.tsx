import { me, readUsers } from "@/lib/accounts";
import { credentials, listItems } from "@/lib/pluggy";
import ConnectBank from "@/components/ConnectBank";
import { kvUpdatedAt } from "@/lib/kv";
import { mailBackupState } from "@/lib/mailBackup";
import { UNDO_KEY } from "@/lib/restore";
import { SYNC_KEY } from "@/lib/shell";
import { withTenant } from "@/lib/tenant";
import InstallHint from "@/components/InstallHint";
import RestoreData from "@/components/RestoreData";
import PushToggle from "@/components/PushToggle";
import { vapidPublicKey } from "@/lib/push";
import { ActionForm } from "@/components/Toaster";
import { myWidgetToken } from "@/lib/widget";
import { dataKeyForDevice, vaultStatus } from "@/lib/vault";
import { headers } from "next/headers";
import { addItemById, createWidgetToken, dropWidgetToken, dropItem, dropUser, eraseMyData, eraseOtherUser, forgetMyUndo, inviteUser, mailBackupNow, toggleAdmin, toggleMailBackup, removePluggy, savePluggy, testMail, undoMyRestore } from "./actions";

export const dynamic = "force-dynamic";

export default async function Conta() {
  const vapid = await vapidPublicKey().catch(() => null);
  const who = await me();
  const host = (await headers()).get("host");
  const widget = await myWidgetToken().catch(() => null);
  const creds = await credentials();
  const vault = await vaultStatus();
  const key = vault === "open" ? await dataKeyForDevice() : null;
  const banks = await listItems().catch(() => []);
  const copy = await mailBackupState().catch(() => null);
  const undo = await kvUpdatedAt(UNDO_KEY).catch(() => null);
  const users = who.admin ? await readUsers() : [];
  // Só o estado da sincronização (quando e quanto), nunca o conteúdo dos dados de ninguém.
  const status = new Map(await Promise.all(users.map(async (u) => {
    const at = await withTenant(u.email, async () => (await kvUpdatedAt(SYNC_KEY)) ?? (await kvUpdatedAt("snapshot.json"))).catch(() => null);
    return [u.email, at ? `sincronizado em ${at.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "ainda não sincronizou"] as const;
  })));
  return (
    <>
      <h1>Minha conta</h1>
      <p className="muted">Entrou como {who.email === "default" ? "dono deste computador" : who.email}{who.admin && " (administrador)"}. {who.email !== "default" && <a href="/cdn-cgi/access/logout"><u>Sair</u></a>}</p>

      {vault !== "off" && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h2>Proteção dos dados</h2>
          <p className="muted">{vault === "open" ? "Seus dados estão trancados com uma senha só sua: nem o administrador do app os abre pelo banco de dados." : "Seus dados estão protegidos só pela chave do servidor, que o administrador do app possui. Crie uma senha própria para trancá-los com uma chave que só você tem."} <a href="/protecao"><u>{vault === "open" ? "Gerenciar" : "Proteger agora"}</u></a></p>
        </section>
      )}

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Credenciais da Pluggy</h2>
        <p className="muted">Ficam criptografadas no banco e só o seu usuário as usa. Pegue em <a href="https://dashboard.pluggy.ai" target="_blank" rel="noreferrer"><u>dashboard.pluggy.ai</u></a>, na sua aplicação (passo a passo em docs/pluggy.md). {creds ? "Cadastradas." : "Ainda não cadastradas."}</p>
        <ActionForm action={savePluggy} done="Credenciais salvas" fail="A Pluggy não aceitou essas credenciais.">
          <p><label className="field">Client ID<input name="clientId" placeholder="Client ID" defaultValue={creds?.clientId} required autoComplete="off" /></label></p>
          <p><label className="field">Client Secret<input name="clientSecret" type="password" placeholder={creds ? "Deixe vazio para manter o atual" : "Client Secret"} autoComplete="off" /></label></p>
          <button>Salvar e testar</button>
        </ActionForm>
        {creds && <ActionForm action={removePluggy} done="Credenciais removidas"><button className="ghost">Remover credenciais</button></ActionForm>}
      </section>

      {creds && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h2>Bancos conectados</h2>
          <p className="muted">Conecte cada banco aqui: abre a janela da Pluggy, você autoriza no seu banco e o app guarda a conexão sozinho. Depois clique em Sincronizar.</p>
          {banks.length === 0 && <p className="muted">Nenhum banco conectado ainda.</p>}
          {banks.map((b) => (
            <div className="line" key={b.id} style={{ alignItems: "center" }}>
              <span>{b.name}<br /><small className={b.problem ? undefined : "muted"} style={b.problem ? { color: "var(--red)" } : undefined}>{b.error ? `Não achei na Pluggy (${b.error})` : b.problem ? "Precisa reconectar" : "Conectado"}{b.updatedAt && ` · atualizado em ${new Date(b.updatedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}</small></span>
              <span style={{ display: "flex", gap: 8 }}>
                {!b.error && <ConnectBank updateItem={b.id} label="Reconectar" ghost />}
                <ActionForm action={dropItem} done="Banco removido do app. O histórico fica guardado e volta se você reconectar."><input type="hidden" name="id" value={b.id} /><button className="ghost">Remover</button></ActionForm>
              </span>
            </div>
          ))}
          <p><ConnectBank sandbox={process.env.PLUGGY_SANDBOX === "1"} /></p>
          <details>
            <summary className="muted">Já tenho o ID de um banco (avançado)</summary>
            <ActionForm action={addItemById} done="Banco adicionado" fail="A Pluggy não encontrou esse ID.">
              <p><input name="id" placeholder="ID do item" required autoComplete="off" /></p>
              <button className="ghost">Adicionar pelo ID</button>
            </ActionForm>
          </details>
        </section>
      )}

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Widget no Android</h2>
        <p className="muted">O app do widget mostra o saldo e os gastos do dia na tela inicial. Ele não tem login do Google: usa um token só seu, que só lê um resumo (saldo, gastos de hoje e ontem, 3 últimas compras). Trocar ou apagar o token desliga o widget na hora.</p>
        {widget ? (
          <>
            <p><a href={`finwidget://config?u=${encodeURIComponent(`https://${host}`)}&t=${widget}${key ? `&k=${key}` : ""}`}><u>Abrir no app do widget (toque aqui no celular)</u></a></p>
            <details>
              <summary className="muted">Ver o token para colar à mão</summary>
              <p><code style={{ wordBreak: "break-all" }}>{widget}</code></p>
            </details>
            <ActionForm action={createWidgetToken} done="Token novo criado. O antigo parou de valer." fail="Não consegui criar. Confira SECRETS_KEY."><button className="ghost">Trocar o token</button></ActionForm>
            <ActionForm action={dropWidgetToken} done="Widget desligado"><button className="ghost">Apagar o token</button></ActionForm>
          </>
        ) : (
          <ActionForm action={createWidgetToken} done="Token criado" fail="Não consegui criar. Confira SECRETS_KEY."><button>Criar token do widget</button></ActionForm>
        )}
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

      {who.email !== "default" && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h2>Meus dados</h2>
          <p className="muted">Baixe uma cópia de tudo o que o app guarda sobre você (transações, regras, metas, conversas). As credenciais da Pluggy e o token do widget não entram. Se você usa senha de proteção, destrave antes.</p>
          <p><a className="btn" href="/api/meus-dados" download>Exportar meus dados (JSON)</a></p>
          {copy && (
            <details>
              <summary>Cópia automática por e-mail ({copy.on ? "ligada" : "desligada"})</summary>
              <p className="muted">Uma vez por semana, se algo mudou, o app manda para {who.email} um arquivo com tudo o que está aqui, trancado com a sua senha de proteção. Sem a senha ou o código de recuperação ninguém abre, nem você.{copy.at && ` Última: ${new Date(copy.at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}.`}</p>
              {copy.on ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <ActionForm action={mailBackupNow} done="Cópia enviada" fail="Não consegui enviar. Confira o e-mail do servidor."><button className="ghost">Enviar uma agora</button></ActionForm>
                  <ActionForm action={toggleMailBackup} done="Cópia automática desligada"><button className="ghost">Desligar</button></ActionForm>
                </div>
              ) : vault === "open" ? (
                <ActionForm action={toggleMailBackup} done="Ligada. A primeira cópia já foi." fail="Não consegui enviar a primeira cópia. Confira o e-mail do servidor."><input type="hidden" name="on" value="1" /><button>Ligar e enviar a primeira</button></ActionForm>
              ) : (
                <p>Para ligar, <a href="/protecao"><u>crie a senha de proteção</u></a>: é ela que tranca a cópia.</p>
              )}
            </details>
          )}
          <details>
            <summary>Restaurar uma cópia</summary>
            <RestoreData />
          </details>
          {undo && (
            <details>
              <summary>Desfazer a restauração de {undo.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</summary>
              <p className="muted">Guardei o que havia antes. Desfazer volta tudo ao que era naquele momento, então o que você mudou depois de restaurar se perde.</p>
              <div style={{ display: "flex", gap: 8 }}>
                <ActionForm action={undoMyRestore} done="Pronto, voltou ao que era antes"><button>Desfazer</button></ActionForm>
                <ActionForm action={forgetMyUndo} done="Cópia de antes apagada"><button className="ghost">Está tudo certo, apagar a cópia de antes</button></ActionForm>
              </div>
            </details>
          )}
          <details>
            <summary>Excluir meus dados</summary>
            <ActionForm action={eraseMyData} done="Dados apagados" fail="Digite APAGAR para confirmar.">
              <p className="muted">Apaga do servidor tudo o que é seu: dados sincronizados, regras, conversas, credenciais da Pluggy, avisos no celular e token do widget. Não dá para desfazer. Os bancos conectados na Pluggy continuam lá; remova-os no painel da Pluggy se quiser.</p>
              <p><label><input type="checkbox" name="access" /> também encerrar o meu acesso</label></p>
              <input name="confirm" placeholder="APAGAR" autoComplete="off" /> <button>Excluir meus dados</button>
            </ActionForm>
          </details>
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
              {u.email !== who.email && (
                <details>
                  <summary className="muted"><small>Apagar dados</small></summary>
                  <ActionForm action={eraseOtherUser} done="Pessoa removida e dados apagados" fail="Digite APAGAR para confirmar.">
                    <input type="hidden" name="email" value={u.email} />
                    <p className="muted"><small>Remove o acesso e apaga tudo de {u.email}. Não dá para desfazer.</small></p>
                    <input name="confirm" placeholder="APAGAR" autoComplete="off" /> <button className="ghost">Apagar</button>
                  </ActionForm>
                </details>
              )}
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
