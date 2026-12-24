"use client";
import { useActionState, useState } from "react";
import { changePasswordAction, lockAction, newRecoveryAction, setupAction, unlockAction, type VaultState } from "@/app/protecao/actions";

const none: VaultState = {};

function RecoveryCode({ code }: { code: string }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <h2>Guarde este código de recuperação</h2>
      <p className="muted">Se você esquecer a senha, é o único jeito de abrir seus dados de novo. Ele aparece só agora. Anote no papel ou salve no seu gerenciador de senhas.</p>
      <p><code style={{ fontSize: 18, letterSpacing: 1, wordBreak: "break-all" }}>{code}</code></p>
      <p><label><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> Guardei o código em lugar seguro</label></p>
      <button disabled={!saved} onClick={() => (window.location.href = "/")}>Continuar</button>
    </>
  );
}

/** done: já tem senha. Criar a senha recarrega a página já com done, e o código mora no estado daqui: por isso é este componente que decide o que mostrar. */
export function SetupForm({ min, done }: { min: number; done: boolean }) {
  const [state, act, pending] = useActionState(setupAction, none);
  if (state.recovery) return <RecoveryCode code={state.recovery} />;
  if (done) return <ManageForms min={min} />;
  return (
    <form action={act}>
      <h2>Proteja seus dados com uma senha só sua</h2>
      <p className="muted">Seus dados financeiros passam a ser trancados com uma chave que sai desta senha. Nem o administrador do app consegue abri-los pelo banco de dados. Você digita a senha uma vez em cada aparelho. A senha não pode ser recuperada por ninguém: por isso você recebe um código de recuperação no próximo passo.</p>
      <p><label className="field">Senha (mínimo {min} caracteres)<input name="password" type="password" minLength={min} required autoComplete="new-password" /></label></p>
      <p><label className="field">Repita a senha<input name="confirm" type="password" minLength={min} required autoComplete="new-password" /></label></p>
      {state.error && <p role="alert" style={{ color: "var(--red)" }}>{state.error}</p>}
      <button disabled={pending}>{pending ? "Protegendo seus dados…" : "Proteger meus dados"}</button>
    </form>
  );
}

export function UnlockForm() {
  const [state, act, pending] = useActionState(unlockAction, none);
  const [recovery, setRecovery] = useState(false);
  return (
    <form action={act}>
      <h2>Digite sua senha</h2>
      <p className="muted">Seus dados estão protegidos. Este aparelho vai lembrar da senha, então só pergunto uma vez.</p>
      {recovery ? (
        <p><label className="field">Código de recuperação<input name="recovery" required autoComplete="off" placeholder="XXXX-XXXX-…" /></label></p>
      ) : (
        <p><label className="field">Senha<input name="password" type="password" required autoComplete="current-password" autoFocus /></label></p>
      )}
      {state.error && <p role="alert" style={{ color: "var(--red)" }}>{state.error}</p>}
      <p><button disabled={pending}>{pending ? "Abrindo…" : "Abrir"}</button> <button type="button" className="ghost" onClick={() => setRecovery(!recovery)}>{recovery ? "Usar a senha" : "Esqueci a senha"}</button></p>
    </form>
  );
}

function ManageForms({ min }: { min: number }) {
  const [state, act, pending] = useActionState(changePasswordAction, none);
  const [code, newCode, making] = useActionState(newRecoveryAction, none);
  if (code.recovery) return <RecoveryCode code={code.recovery} />;
  return (
    <>
      <h2>Seus dados estão protegidos</h2>
      <p className="muted">Eles estão trancados com a sua senha. Este aparelho está destrancado.</p>
      <form action={act}>
        <h3>Trocar a senha</h3>
        <p><label className="field">Senha atual<input name="current" type="password" required autoComplete="current-password" /></label></p>
        <p><label className="field">Senha nova (mínimo {min})<input name="next" type="password" minLength={min} required autoComplete="new-password" /></label></p>
        <p><label className="field">Repita a senha nova<input name="confirm" type="password" minLength={min} required autoComplete="new-password" /></label></p>
        {state.error && <p role="alert" style={{ color: "var(--red)" }}>{state.error}</p>}
        {state.ok && <p style={{ color: "var(--green)" }}>Senha trocada.</p>}
        <button disabled={pending}>Trocar senha</button>
      </form>
      <form action={newCode}>
        <h3>Código de recuperação</h3>
        <p className="muted">É o único jeito de abrir seus dados se você esquecer a senha. Se não anotou ou perdeu o seu, gere outro. O anterior deixa de valer.</p>
        <p><label className="field">Senha atual<input name="current" type="password" required autoComplete="current-password" /></label></p>
        {code.error && <p role="alert" style={{ color: "var(--red)" }}>{code.error}</p>}
        <button disabled={making}>{making ? "Gerando…" : "Gerar código novo"}</button>
      </form>
      <form action={lockAction} style={{ marginTop: 16 }}><p><button className="ghost">Sair deste aparelho (pedir a senha de novo)</button></p></form>
    </>
  );
}
