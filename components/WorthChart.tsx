import { privacy } from "@/lib/privacy";
import type { History } from "@/lib/store";
import { Worth } from "./charts";

const br = (d: string) => d.split("-").reverse().join("/");

export default async function WorthChart({ history }: { history: History }) {
  const { brl, plot } = await privacy();
  const days = Object.entries(history).sort(([a], [b]) => a.localeCompare(b));
  if (days.length < 2)
    return (
      <p className="muted">
        O gráfico aparece a partir do segundo dia de dados. {days.length === 1 ? `O primeiro ponto é de ${br(days[0][0])}.` : "O primeiro ponto entra na próxima sincronização."}
      </p>
    );
  const p = plot(Math.max(...days.map(([, v]) => Math.abs(v.netWorth))));
  return <Worth data={days.map(([d, v]) => ({ t: Date.parse(d), label: br(d), value: p(v.netWorth), tip: [{ text: brl(v.netWorth) }] }))} />;
}
