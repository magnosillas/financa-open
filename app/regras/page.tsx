import CategoryIcon from "@/components/CategoryIcon";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { ActionForm } from "@/components/Toaster";
import { brl, cardNumber, ME, monthLabel, txName } from "@/lib/analytics";
import { cardBill } from "@/lib/bills";
import { ruleKey } from "@/lib/rules";
import { readOwners, readPeople, readStatements, readWords } from "@/lib/store";
import { loadView } from "@/lib/view";
import { privacy } from "@/lib/privacy";
import type { Transaction } from "@/lib/types";
import { deleteOwnerRule, deletePerson, importFiles, readFolder, reviewOwner, saveOwnerRule, savePeople, saveWords, toggleSplit } from "./actions";

export const dynamic = "force-dynamic";

const d = (x: string) => x.split("-").reverse().join("/");

export default async function Regras() {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  if ((await privacy()).hidden) return <><h1>Regras e extratos</h1><div className="card empty"><p>Esta tela fica desligada no modo demonstração.</p></div></>;
  const { s, cards, split, people: who } = loaded;
  const [owners, words, statements, registry] = await Promise.all([readOwners(), readWords(), readStatements(), readPeople()]);
  const me = registry.people.find((p) => p.me)!;
  const cardNos = [...new Set([...s.transactions.map(cardNumber).filter((n) => n !== null), ...registry.people.flatMap((p) => p.cards)])].sort();

  // Uma linha por loja: é assim que se responde mais rápido.
  const open = new Map<string, Transaction[]>();
  for (const t of s.transactions) if (t.ownerOpen && t.type === "DEBIT") open.set(ruleKey(t), [...(open.get(ruleKey(t)) ?? []), t]);
  const review = [...open.values()].map((txs) => ({ txs, total: txs.reduce((x, t) => x + t.amount, 0) })).sort((a, b) => b.total - a.total);

  const files = statements.map((st) => {
    const account = s.accounts.find((a) => a.id === st.accountId);
    const added = s.transactions.filter((t) => t.ofx && t.accountId === st.accountId && st.txs.some((o) => t.purchaseId === `${st.accountId}|${o.id}` && t.memo === o.memo)).length;
    const bill = account && (s.bills[account.id] ?? []).find((b) => b.billClosingDate && Math.abs(Date.parse(String(b.billClosingDate).slice(0, 10)) - Date.parse(st.end)) <= 3 * 86400000);
    const month = bill ? String(bill.dueDate).slice(0, 7) : null;
    const b = month ? cardBill(s, account!, month) : null;
    // O total que o app calcula com a lista de compras, contra o do extrato.
    const off = b && st.balance !== null ? Math.abs(b.total - b.gap + st.balance) : null;
    return { st, month, added, off };
  });

  return (
    <>
      <h1>Regras e extratos</h1>
      <p className="muted">{split ? "O app decide de quem é cada compra pelo cartão, e a categoria pela loja." : "O app decide a categoria de cada compra."} Toque numa compra, em Transações, para ver o motivo.</p>

      {split && <section className="card" style={{ marginBottom: 16 }}>
        <h2>De quem são estas compras?</h2>
        {review.length === 0 ? <p className="muted">Nada para revisar.</p> : (
          <p className="muted">O banco não disse o cartão. Quando as outras compras na loja dão uma pista, o botão sugerido vem destacado. Até você tocar em um, contam como suas.</p>
        )}
        {review.map(({ txs, total }) => (
          <div className="line" key={txs[0].id} style={{ alignItems: "center", flexWrap: "wrap" }}>
            <span>{txName(txs[0])}<br /><small className="muted">{txs.length} {txs.length === 1 ? "lançamento" : "lançamentos"}, {brl(total)}, o último em {d(String(txs.map((t) => t.date).sort().at(-1)).slice(0, 10))}{txs[0].ownerHint && <><br />Sugestão: {txs[0].ownerHint.owner === ME ? "sua" : txs[0].ownerHint.owner}, por {txs[0].ownerHint.why}</>}</small></span>
            <ActionForm action={reviewOwner} done="Salvo" className="nick">
              {txs.map((t) => <input type="hidden" name="id" value={t.id} key={t.id} />)}
              {who.map((o) => <button className={o === txs[0].ownerHint?.owner ? undefined : "ghost"} key={o} name="owner" value={o}>{o === ME ? "Minha" : o}</button>)}
            </ActionForm>
          </div>
        ))}
      </section>}

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Dividir gastos entre pessoas</h2>
        <p className="muted">{registry.split
          ? registry.people.length > 1 ? "Ligado. Cada cartão conta para quem usa." : "Ligado, mas só vale depois de cadastrar mais uma pessoa."
          : "Desligado. Todas as compras contam como suas. O que você já cadastrou fica guardado."}</p>
        <ActionForm action={toggleSplit} done={registry.split ? "Divisão desligada" : "Divisão ligada"}>
          <button className={registry.split ? "ghost" : undefined}>{registry.split ? "Desligar divisão" : "Ligar divisão"}</button>
        </ActionForm>
        {registry.split && (
          <>
            <ActionForm action={savePeople} done="Pessoas salvas" fail={`Não salvei. Os nomes não podem repetir, e "${ME}" é só para quem usa o app.`} key={JSON.stringify(registry)} style={{ paddingTop: 12 }}>
              {registry.people.map((p) => (
                <div className="line" key={p.id} style={{ alignItems: "center" }}>
                  <input name={`name:${p.id}`} defaultValue={p.name} required maxLength={30} aria-label={`Nome de ${p.name}`} style={{ width: 160 }} />
                  <label className="radio"><input type="radio" name="me" value={p.id} defaultChecked={p.me} /> Sou eu</label>
                </div>
              ))}
              <input name="new" maxLength={30} placeholder="Nova pessoa" aria-label="Nova pessoa" style={{ width: 160, marginBottom: 8 }} />
              {registry.people.length > 1 && cardNos.map((n) => (
                <div className="line" key={n} style={{ alignItems: "center" }}>
                  <label htmlFor={`card-${n}`}>Cartão •{n}{cards[n]?.name && <small className="muted"> {cards[n].name}</small>}</label>
                  <select id={`card-${n}`} name={`card:${n}`} defaultValue={registry.people.find((p) => p.cards.includes(n))?.id ?? me.id}>
                    {registry.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              ))}
              <button style={{ marginTop: 8 }}>Salvar pessoas</button>
            </ActionForm>
            {registry.people.filter((p) => !p.me).map((p) => (
              <details key={p.id} style={{ paddingTop: 10 }}>
                <summary className="muted">Apagar {p.name}</summary>
                <ActionForm action={deletePerson} done="Pessoa apagada" style={{ paddingTop: 8 }}>
                  <p className="muted">Os cartões e as compras de {p.name} voltam a contar como seus, e as lojas com esse dono saem da lista.</p>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="danger">Apagar {p.name}</button>
                </ActionForm>
              </details>
            ))}
          </>
        )}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Importar faturas e extratos</h2>
        <p className="muted">No app do banco, exporte a fatura em OFX. O que já veio pela conexão não entra de novo.</p>
        <ActionForm action={importFiles} done="Arquivos importados" fail="Não importei nada. Confira se os arquivos são OFX de uma conta conectada." className="nick" style={{ alignItems: "center" }}>
          <input type="file" name="ofx" accept=".ofx" multiple required aria-label="Arquivos OFX" style={{ width: "auto", flex: "1 1 220px" }} />
          <button>Importar</button>
        </ActionForm>
        <ActionForm action={readFolder} done="Pasta lida" style={{ margin: "10px 0" }}><button className="ghost">Ler a pasta data/import/ofx</button></ActionForm>
        {files.length > 0 && (
          <details>
            <summary>{files.length} importados, {files.reduce((x, f) => x + f.added, 0)} compras que faltavam</summary>
            {files.map(({ st, month, added, off }) => (
              <div className="line" key={st.account + st.start}>
                <span>{month ? `Fatura de ${monthLabel(month)}` : `${d(st.start)} a ${d(st.end)}`}<br /><small className="muted">{st.txs.length} lançamentos, {added} novos</small></span>
                <span style={{ textAlign: "right" }}><Money>{brl(Math.abs(st.balance ?? 0))}</Money><br />{off !== null && <span className={`pill ${off < 0.05 ? "ok" : "bad"}`}>{off < 0.05 ? "bate com o banco" : `diferença de ${brl(off)}`}</span>}</span>
              </div>
            ))}
          </details>
        )}
      </section>

      {split && <section className="card" style={{ marginBottom: 16 }}>
        <h2>Lojas com dono fixo</h2>
        <p className="muted">Só vale quando o banco não diz o cartão. Com cartão, vale o dono do cartão.</p>
        {owners.rules.map((r) => (
          <div className="line" key={r.match} style={{ alignItems: "center" }}>
            <span>{r.name} <span className="pill">{r.owner === ME ? "você" : r.owner}</span></span>
            <ActionForm action={deleteOwnerRule} done="Loja apagada">
              <input type="hidden" name="match" value={r.match} />
              <button className="ghost" aria-label={`Apagar ${r.name}`}>Apagar</button>
            </ActionForm>
          </div>
        ))}
        <ActionForm action={saveOwnerRule} done="Loja salva" className="nick" style={{ paddingTop: 8 }}>
          <input name="name" required maxLength={60} placeholder="Nome da loja" aria-label="Nome da loja" />
          <select name="owner" aria-label="De quem é">{who.map((o) => <option key={o}>{o}</option>)}</select>
          <button className="ghost">Salvar loja</button>
        </ActionForm>
      </section>}

      <section className="card">
        <h2>Palavras de cada categoria</h2>
        <p className="muted">Usadas quando o banco não diz a categoria. Separe por vírgula. Com * no fim, vale o começo da palavra: lanch* pega lanche e lanchonete.</p>
        {(s.groups ?? []).filter((g) => g.id !== "interno").map((g) => (
          <details key={g.id} style={{ padding: "6px 0" }}>
            <summary><CategoryIcon group={g} small /> {g.name} <small className="muted">({words[g.id]?.length ?? 0})</small></summary>
            <ActionForm action={saveWords} done="Palavras salvas" className="field" style={{ padding: "8px 0" }} key={words[g.id]?.join()}>
              <input type="hidden" name="group" value={g.id} />
              <textarea name="words" rows={3} defaultValue={words[g.id]?.join(", ")} aria-label={`Palavras de ${g.name}`} />
              <div><button className="ghost">Salvar palavras</button></div>
            </ActionForm>
          </details>
        ))}
      </section>
    </>
  );
}
