import type { Usage } from "@/lib/budgets";
import { groupInfo } from "@/lib/categories";
import { privacy } from "@/lib/privacy";
import type { Cards, Snapshot } from "@/lib/types";
import CategoryIcon from "./CategoryIcon";
import Go from "./Go";
import Money from "./Money";

export default async function BudgetRow({ u, s, cards, i, month, volta }: { u: Usage; s: Snapshot; cards: Cards; i: number; month: string; volta: string }) {
  const { brl, card, link } = await privacy();
  const pct = (u.spent / u.limit) * 100;
  const color = pct >= 100 ? "var(--red)" : pct >= 80 ? "var(--amber)" : "var(--accent)";
  const group = u.kind === "category" ? groupInfo(s, u.key) : null;
  return (
    <Go href={link({ mes: month, [group ? "cat" : "cartao"]: u.key, volta })} style={{ flex: "1 1 150px", minWidth: 0, display: "flex", gap: 12, alignItems: "center" }}>
      {group && <CategoryIcon group={group} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="card-head">
          <b>{group ? group.name : card(u.key, cards, i)}</b>
          <small className="muted">{pct.toFixed(0)}%{pct > 100 && ", passou"}</small>
        </div>
        <div className="bar" style={{ margin: "5px 0" }}><div style={{ width: `${Math.min(100, pct)}%`, background: color }} /></div>
        <small className="muted"><Money>{brl(u.spent)}</Money> de <Money>{brl(u.limit)}</Money></small>
      </div>
    </Go>
  );
}
