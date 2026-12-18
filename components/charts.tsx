"use client";
import { useRouter } from "next/navigation";
import { describe } from "@/lib/describe";
import { Bar, BarChart, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Os textos chegam prontos do servidor: no modo demonstração o navegador só recebe
 * proporções e valores mascarados (ver privacy().plot).
 */
type TipRow = { text: string; color?: string };
type Datum = { label: string; tip: TipRow[]; href?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Tip({ active, payload }: { active?: boolean; payload?: readonly any[] }) {
  const d = payload?.[0]?.payload as Datum | undefined;
  if (!active || !d) return null;
  return (
    <div className="tip">
      <b>{d.label}</b>
      {d.tip.map((r) => <div key={r.text}>{r.color && <span className="dot" style={{ background: r.color }} />}{r.text}</div>)}
    </div>
  );
}

/** hrefs: um por faixa vertical, da esquerda para a direita. Pela posição do clique, porque no toque a recharts não informa a barra. */
function Frame({ height, label, hrefs, children }: { height: number; label: string; hrefs?: (string | undefined)[]; children: React.ReactElement }) {
  const router = useRouter();
  const open = (e: React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const href = hrefs?.[Math.floor(((e.clientX - box.left) / box.width) * hrefs.length)];
    if (href) router.push(href);
  };
  return (
    <div className="chart" role="img" aria-label={label} style={{ height, cursor: hrefs?.some(Boolean) ? "pointer" : undefined }} onClick={open}>
      <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 320, height }}>{children}</ResponsiveContainer>
    </div>
  );
}
const axis = { tickLine: false, axisLine: false, interval: "preserveStartEnd" as const, tick: { fill: "var(--muted)", fontSize: 12 } };

export function Donut({ data, label, center }: { data: (Datum & { value: number; color: string })[]; label: string; center?: string }) {
  const router = useRouter();
  return (
    <div className="chart" role="img" aria-label={describe(label, data)} style={{ width: 190, height: 190, position: "relative" }}>
      <PieChart width={190} height={190}>
        <Pie data={data} dataKey="value" nameKey="label" innerRadius={58} outerRadius={92} paddingAngle={1.5} cornerRadius={4} stroke="none" isAnimationActive={false} onClick={(_, i) => data[i]?.href && router.push(data[i].href)}>
          {data.map((d, i) => <Cell key={i} fill={d.color} cursor={d.href && "pointer"} />)}
        </Pie>
        <Tooltip content={Tip} isAnimationActive={false} />
      </PieChart>
      {center && <div className="donut-center" aria-hidden="true"><small>Total</small><b>{center}</b></div>}
    </div>
  );
}

export function InOut({ data }: { data: (Datum & { in: number; out: number; inHref: string; outHref: string })[] }) {
  return (
    <Frame height={220} label={describe("Entradas e saídas por mês", data)} hrefs={data.flatMap((d) => [d.inHref, d.outHref])}>
      <BarChart data={data} barGap={3} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
        <XAxis dataKey="label" {...axis} />
        <Tooltip content={Tip} cursor={{ fill: "var(--panel2)" }} isAnimationActive={false} />
        <Bar dataKey="in" name="Entradas" fill="var(--green)" radius={[5, 5, 0, 0]} maxBarSize={20} isAnimationActive={false} />
        <Bar dataKey="out" name="Saídas" fill="var(--red)" radius={[5, 5, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

export function Bars({ data, color = "var(--accent)", height = 110, label }: { data: (Datum & { value: number })[]; color?: string; height?: number; label: string }) {
  return (
    <Frame height={height} label={describe(label, data)} hrefs={data.map((d) => d.href)}>
      <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <XAxis dataKey="label" {...axis} />
        <Tooltip content={Tip} cursor={{ fill: "var(--panel2)" }} isAnimationActive={false} />
        <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

export function Worth({ data }: { data: (Datum & { value: number; t: number })[] }) {
  return (
    <Frame height={190} label={describe("Patrimônio líquido por dia", data.length > 6 ? [data[0], data[Math.floor(data.length / 2)], data[data.length - 1]] : data)}>
      <LineChart data={data} margin={{ top: 10, right: 24, bottom: 0, left: 24 }}>
        <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => data.find((d) => d.t === t)?.label ?? ""} ticks={[data[0].t, data[data.length - 1].t]} {...axis} />
        <YAxis hide domain={["dataMin", "dataMax"]} padding={{ top: 8, bottom: 12 }} />
        <ReferenceLine y={0} stroke="var(--line)" />
        <Tooltip content={Tip} cursor={{ stroke: "var(--line)" }} isAnimationActive={false} />
        <Line dataKey="value" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 4, fill: "var(--accent)", stroke: "var(--panel)", strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </Frame>
  );
}
