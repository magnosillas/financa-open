"use client";
import { Plus, Search } from "lucide-react";
import { useState, useTransition } from "react";
import { createCategory, setCategory, setOwner } from "@/app/transacoes/actions";
import { ICONS, type Group, type IconName } from "@/lib/categories";
import type { Row } from "@/lib/rows";
import CategoryIcon, { ICON } from "./CategoryIcon";
import Drawer from "./Drawer";
import Money from "./Money";
import { toast } from "./Toaster";

const COLORS = ["#3fa866", "#22a39d", "#3f8ee6", "#5a6df2", "#9b62e8", "#d455b8", "#e64f70", "#ee7a35", "#d9a21b", "#a8744a"];

type Props = { rows: Row[]; groups: Group[]; days?: Record<string, { label: string; total: string }>; locked: boolean; laterTotal: string; people: string[] };

/** Lista de transações; com days, separa por dia. O que tem data futura fica recolhido no fim, somando laterTotal. Clicar abre os detalhes e a troca de categoria. */
export default function TxList({ rows, groups, days, locked, laterTotal, people }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId);
  const past = rows.filter((r) => !r.future);
  const later = rows.filter((r) => r.future).sort((a, b) => a.day.localeCompare(b.day));
  const sections = days ? Object.keys(days).map((d) => ({ day: d, rows: past.filter((r) => r.day === d) })) : past.length ? [{ day: "", rows: past }] : [];
  const list = (items: Row[]) => (
    <div className="card rows">
      {items.map((r) => (
        <button className={`row ${r.internal ? "off" : ""}`} key={r.id} onClick={() => setOpenId(r.id)} aria-haspopup="dialog">
          <CategoryIcon group={r.group} />
          <span style={{ minWidth: 0 }}>
            <span className="t">{r.title}</span>
            <span className="d">
              {(!days || r.future) && <span>{r.date}</span>}
              <span>{r.group.name}</span>
              {days && r.card && <span className="pill">{r.card}</span>}
              {r.installment && <span className="pill">{r.installment}</span>}
              {r.purchase && <span>de {!r.purchase.exact && "aprox. "}{r.purchase.total}</span>}
              {r.tags.map((t) => <span className="pill" key={t}>{t}</span>)}
            </span>
          </span>
          <Money tone={r.credit && !r.internal ? "pos" : undefined}>{r.amount}</Money>
        </button>
      ))}
    </div>
  );

  return (
    <>
      {sections.map((s) => (
        <section key={s.day}>
          {days && <div className="day"><span>{days[s.day].label}</span><span className="num">{days[s.day].total}</span></div>}
          {list(s.rows)}
        </section>
      ))}
      {later.length > 0 && (
        <details className="later" open={past.length === 0}>
          <summary>Próximas parcelas e lançamentos futuros ({later.length} · {laterTotal})</summary>
          <p className="muted">São compras que você já fez. Cada parcela já está na fatura do mês dela, mas o banco só lança na data.</p>
          {list(later)}
        </details>
      )}
      <Drawer open={!!open} onClose={() => setOpenId(null)} title="Detalhes">
        {open && <Details key={open.id} row={open} groups={groups} people={people} locked={locked} onDone={() => setOpenId(null)} />}
      </Drawer>
    </>
  );
}

function Details({ row: r, groups, people, locked, onDone }: { row: Row; groups: Group[]; people: string[]; locked: boolean; onDone: () => void }) {
  const [owner, setWho] = useState(r.owner);
  const [group, setGroup] = useState(r.group.id);
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"one" | "all" | "card">("one");
  const [creating, setCreating] = useState(false);
  const [saving, start] = useTransition();
  const plain = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const found = groups.filter((g) => plain(g.name).includes(plain(q))).sort((a, b) => Number(b.id === r.group.id) - Number(a.id === r.group.id));

  const save = (id: string) =>
    start(async () => {
      try {
        await setCategory(r.id, id, scope);
        toast(id ? (scope === "one" ? "Categoria trocada" : "Categoria trocada em todas as parecidas") : "Categoria original de volta");
        onDone();
      } catch (e) {
        toast((e as Error).message || "Não consegui salvar a categoria.", true);
      }
    });

  const saveOwner = (to: "one" | "all") =>
    start(async () => {
      try {
        await setOwner(r.id, owner, to);
        toast(to === "one" ? "Dono desta compra trocado" : "Dono trocado nas compras dessa loja sem cartão");
        onDone();
      } catch {
        toast("Não consegui salvar de quem é.", true);
      }
    });

  return (
    <>
      <div className="stat">
        <div className="value"><Money tone={r.credit && !r.internal ? "pos" : undefined}>{r.amount}</Money></div>
        <div>{r.title}</div>
      </div>
      <div>
        <div className="line"><span className="muted">Data</span><span>{r.date}</span></div>
        <div className="line"><span className="muted">Conta ou cartão</span><span>{r.card || r.account}</span></div>
        {r.noCard && <p className="muted" style={{ margin: 0 }}><small>O banco lançou no número principal da conta e não disse qual cartão foi.</small></p>}
        {r.installment && <div className="line"><span className="muted">Parcela</span><span>{r.installment.replace("/", " de ")}</span></div>}
        {r.purchase && (
          <>
            <div className="line"><span className="muted">Valor total da compra</span><b>{!r.purchase.exact && "aprox. "}{r.purchase.total}</b></div>
            {r.purchase.date && <div className="line"><span className="muted">Data da compra</span><span>{r.purchase.date}</span></div>}
            <div className="line"><span className="muted">Parcelas já lançadas</span><span>{r.purchase.launched}</span></div>
            <div className="line"><span className="muted">Ainda vai ser lançado</span><span>{r.purchase.left}</span></div>
          </>
        )}
        <div className="line"><span className="muted">Como veio do banco</span><span>{r.raw}</span></div>
        <div className="line"><span className="muted">Categoria do banco</span><span>{r.detail}</span></div>
        {r.memo && r.memo !== r.raw && <div className="line"><span className="muted">No extrato</span><span>{r.memo}</span></div>}
        {r.groupWhy && <p className="muted" style={{ margin: 0 }}><small>{r.group.name}: {r.groupWhy}.</small></p>}
        {people.length > 0 && (
          <div className="line" style={{ alignItems: "center" }}>
            <label className="muted" htmlFor="owner">De quem é</label>
            <select id="owner" value={owner} onChange={(e) => setWho(e.target.value)}>
              {[...new Set([r.owner, ...people])].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
        )}
        {r.ownerWhy && <p className="muted" style={{ margin: 0 }}><small>{r.owner}: {r.ownerWhy}.</small></p>}
        {owner !== r.owner && (
          <div className="actions">
            <button disabled={saving} onClick={() => saveOwner("one")}>Só esta compra</button>
            {!r.onCard && <button className="ghost" disabled={saving} onClick={() => saveOwner("all")}>Todas dessa loja sem cartão</button>}
          </div>
        )}
      </div>
      {locked ? (
        <p className="muted">Para trocar a categoria, saia do modo demonstração.</p>
      ) : creating ? (
        <NewCategory
          onCancel={() => setCreating(false)}
          onCreated={(id) => {
            setGroup(id);
            setQ("");
            setCreating(false);
          }}
        />
      ) : (
        <form
          className="field"
          style={{ gap: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            save(group);
          }}
        >
          <fieldset className="field">
            <legend>Categoria</legend>
            <div className="search" style={{ flex: "none" }}>
              <Search size={17} aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar categoria" aria-label="Buscar categoria" />
            </div>
            <div className="picker">
              {found.map((g) => (
                <label key={g.id}>
                  <input type="radio" name="group" value={g.id} checked={group === g.id} onChange={() => setGroup(g.id)} />
                  <CategoryIcon group={g} small />
                  {g.name}
                </label>
              ))}
            </div>
            <button type="button" className="link" onClick={() => setCreating(true)}><Plus size={15} style={{ verticalAlign: "-2px" }} aria-hidden="true" /> Criar categoria</button>
          </fieldset>
          <fieldset className="field">
            <legend>Onde aplicar</legend>
            <label className="radio"><input type="radio" name="scope" checked={scope === "one"} onChange={() => setScope("one")} /> Só nesta</label>
            <label className="radio"><input type="radio" name="scope" checked={scope === "all"} onChange={() => setScope("all")} /> Todas as parecidas ({r.similar}) e as próximas</label>
            {r.onCard && <label className="radio"><input type="radio" name="scope" checked={scope === "card"} onChange={() => setScope("card")} /> As parecidas, só neste cartão</label>}
          </fieldset>
          <div className="actions">
            <button disabled={saving}>{saving ? "Salvando…" : "Salvar categoria"}</button>
            {r.changed && <button type="button" className="ghost" disabled={saving} onClick={() => save("")}>Voltar à original</button>}
          </div>
        </form>
      )}
    </>
  );
}

function NewCategory({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<IconName>("gift");
  const [color, setColor] = useState(COLORS[3]);
  const [saving, start] = useTransition();
  return (
    <form
      className="field"
      style={{ gap: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            onCreated(await createCategory({ name, icon, color }));
            toast("Categoria criada. Agora salve para aplicar.");
          } catch {
            toast("Não consegui criar a categoria.", true);
          }
        });
      }}
    >
      <label className="field"><span>Nome da categoria</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required autoFocus /></label>
      <fieldset className="field">
        <legend>Ícone</legend>
        <div className="swatches">
          {ICONS.map((i) => {
            const Icon = ICON[i];
            return <button type="button" key={i} aria-label={`Ícone ${i}`} aria-pressed={icon === i} onClick={() => setIcon(i)}><Icon size={18} /></button>;
          })}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Cor</legend>
        <div className="swatches">
          {COLORS.map((c, i) => <button type="button" key={c} aria-label={`Cor ${i + 1}`} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}
        </div>
      </fieldset>
      <div className="actions">
        <button disabled={saving || !name.trim()}>{saving ? "Criando…" : "Criar categoria"}</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
