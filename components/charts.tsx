"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { describe } from "@/lib/describe";

/**
 * Gráficos em HTML e SVG, sem biblioteca. Os textos chegam prontos do servidor: no modo demonstração o navegador só recebe
 * proporções e valores mascarados (ver privacy().plot).
 */
type TipRow = { text: string; color?: string };
type Datum = { label: string; tip: TipRow[]; href?: string };

const LABELS = 26; // altura da linha de rótulos, em px

/** Largura do elemento em px; começa em 320 (o que o servidor desenha) e acompanha a tela. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    seen.observe(ref.current!);
    return () => seen.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A caixa com os valores, ao lado de x e sem sair do gráfico. */
function Tip({ d, x, y, width }: { d: Datum; x: number; y: number; width: number }) {
  const side: CSSProperties = x > width / 2 ? { right: width - x + 10 } : { left: x + 10 };
  return (
    <div className="tip" style={{ ...side, top: y }}>
      <b>{d.label}</b>
      {d.tip.map((r) => <div key={r.text}>{r.color && <span className="dot" style={{ background: r.color }} />}{r.text}</div>)}
    </div>
  );
}

/**
 * Área do gráfico: diz em que ponto (0 a 1, da esquerda para a direita) o mouse ou o dedo está e abre o link da faixa clicada.
 * hrefs: um por faixa vertical, da esquerda para a direita.
 */
function Frame({ height, label, hrefs, children }: { height: number; label: string; hrefs?: (string | undefined)[]; children: (width: number, at: number | null) => ReactNode }) {
  const router = useRouter();
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const pos = (e: { currentTarget: HTMLElement; clientX: number }) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(0.9999, Math.max(0, (e.clientX - box.left) / box.width));
  };
  const point = (e: PointerEvent<HTMLElement>) => setAt(pos(e));
  const open = (e: React.MouseEvent<HTMLElement>) => {
    const href = hrefs?.[Math.floor(pos(e) * hrefs.length)];
    if (href) router.push(href);
  };
  return (
    <div ref={ref} className="chart" role="img" aria-label={label} style={{ height, cursor: hrefs?.some(Boolean) ? "pointer" : undefined }} onClick={open} onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)} onPointerCancel={() => setAt(null)}>
      {children(width, at)}
    </div>
  );
}

const TAU = Math.PI * 2;
const SIZE = 190, R0 = 58, R1 = 92, ROUND = 3;
/**
 * Fatia do anel, do ângulo a ao b (em voltas). É desenhada ROUND px menor de cada lado e o contorno da mesma cor devolve o
 * tamanho, com os cantos arredondados. Fatia fina demais para isso vira só um traço.
 */
function slice(a: number, b: number): { d: string; stroke: number } {
  const p = (r: number, t: number) => `${(SIZE / 2 + r * Math.cos(t)).toFixed(2)} ${(SIZE / 2 - r * Math.sin(t)).toFixed(2)}`;
  const gap = 0.75; // metade do espaço entre fatias, em px no meio do anel
  const [t0, t1] = [a * TAU, b * TAU];
  const r0 = R0 + ROUND, r1 = R1 - ROUND;
  const [i, o] = [(ROUND + gap) / r0, (ROUND + gap) / r1];
  if (t1 - t0 <= i * 2) {
    const mid = (t0 + t1) / 2;
    return { d: `M${p(R0, mid)}L${p(R1, mid)}`, stroke: Math.max(1, ((t1 - t0) * (R0 + R1)) / 2 - gap * 2) };
  }
  const arc = (r: number, from: number, to: number) => `A${r} ${r} 0 ${Math.abs(to - from) > Math.PI ? 1 : 0} ${to > from ? 0 : 1} ${p(r, to)}`;
  return { d: `M${p(r1, t0 + o)}${arc(r1, t0 + o, t1 - o)}L${p(r0, t1 - i)}${arc(r0, t1 - i, t0 + i)}Z`, stroke: ROUND * 2 };
}

export function Donut({ data, label, center }: { data: (Datum & { value: number; color: string })[]; label: string; center?: string }) {
  const router = useRouter();
  const [on, setOn] = useState<{ i: number; x: number; y: number } | null>(null);
  const total = data.reduce((x, d) => x + Math.max(0, d.value), 0);
  let sum = 0;
  return (
    <div className="chart" role="img" aria-label={describe(label, data)} style={{ width: SIZE, height: SIZE }} onPointerLeave={() => setOn(null)}>
      <svg width={SIZE} height={SIZE} aria-hidden="true">
        {total > 0 && data.map((d, i) => {
          if (d.value <= 0) return null;
          const from = sum / total;
          const to = (sum += d.value) / total;
          const over = (e: PointerEvent<SVGElement>) => {
            const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
            setOn({ i, x: e.clientX - box.left, y: e.clientY - box.top });
          };
          const same = { onPointerMove: over, onPointerDown: over, onClick: () => { if (d.href) router.push(d.href); }, style: { cursor: d.href && "pointer" } };
          // Uma categoria só: anel inteiro, sem emenda.
          if (from === 0 && to === 1) return <circle key={i} cx={SIZE / 2} cy={SIZE / 2} r={(R0 + R1) / 2} fill="none" stroke={d.color} strokeWidth={R1 - R0} pointerEvents="stroke" {...same} />;
          const s = slice(from, to);
          return <path key={i} d={s.d} fill={d.color} stroke={d.color} strokeWidth={s.stroke} strokeLinejoin="round" {...same} />;
        })}
      </svg>
      {center && <div className="donut-center" aria-hidden="true"><small>Total</small><b>{center}</b></div>}
      {on && data[on.i] && <Tip d={data[on.i]} x={on.x} y={on.y} width={SIZE} />}
    </div>
  );
}

/** Barras verticais em faixas iguais, uma por item de data, com uma ou mais séries lado a lado. */
function Columns({ data, series, height, top, size, round, width, at }: { data: Datum[]; series: { values: number[]; color: string }[]; height: number; top: number; size: number; round: number; width: number; at: number | null }) {
  const all = series.flatMap((s) => s.values);
  const hi = Math.max(0, ...all), lo = Math.min(0, ...all);
  const plot = height - LABELS - top;
  const px = (v: number) => (hi === lo ? 0 : (Math.abs(v) / (hi - lo)) * plot);
  const zero = top + px(hi); // onde fica o zero; só não é embaixo quando há valor negativo (estorno maior que o gasto)
  const band = width / data.length;
  const bar = Math.min(size, (band * 0.8 - 3 * (series.length - 1)) / series.length);
  const on = at === null ? -1 : Math.floor(at * data.length);
  // Rótulos que não cabem são pulados, contando do último (o mês mais recente) para trás.
  const text = Math.max(...data.map((d) => d.label.length)) * 6.6;
  const step = Math.ceil((text + 6) / band);
  return (
    <>
      {on >= 0 && <div className="band" style={{ left: on * band, width: band, top, height: plot }} />}
      {data.map((d, i) => (
        <div key={i} aria-hidden="true">
          {series.map((s, k) => {
            const v = s.values[i];
            const h = px(v);
            const left = (i + 0.5) * band + (k - series.length / 2) * (bar + 3) + 1.5;
            return h > 0 && <div key={k} className="bar" style={{ left, width: bar, height: h, top: v > 0 ? zero - h : zero, background: s.color, borderRadius: v > 0 ? `${round}px ${round}px 0 0` : `0 0 ${round}px ${round}px` }} />;
          })}
          {(data.length - 1 - i) % step === 0 && <span className="tick" style={{ left: Math.max(text / 2, Math.min(width - text / 2, (i + 0.5) * band)) }}>{d.label}</span>}
        </div>
      ))}
      {on >= 0 && <Tip d={data[on]} x={(on + 0.5) * band} y={top} width={width} />}
    </>
  );
}

export function InOut({ data }: { data: (Datum & { in: number; out: number; inHref: string; outHref: string })[] }) {
  return (
    <Frame height={220} label={describe("Entradas e saídas por mês", data)} hrefs={data.flatMap((d) => [d.inHref, d.outHref])}>
      {(width, at) => <Columns data={data} series={[{ values: data.map((d) => d.in), color: "var(--green)" }, { values: data.map((d) => d.out), color: "var(--red)" }]} height={220} top={8} size={20} round={5} width={width} at={at} />}
    </Frame>
  );
}

export function Bars({ data, color = "var(--accent)", height = 110, label }: { data: (Datum & { value: number })[]; color?: string; height?: number; label: string }) {
  return (
    <Frame height={height} label={describe(label, data)} hrefs={data.map((d) => d.href)}>
      {(width, at) => <Columns data={data} series={[{ values: data.map((d) => d.value), color }]} height={height} top={4} size={30} round={4} width={width} at={at} />}
    </Frame>
  );
}

/** Linha por dia. Precisa de pelo menos dois pontos, em ordem de data. */
export function Worth({ data }: { data: (Datum & { value: number; t: number })[] }) {
  const height = 190, side = 24, top = 18, bottom = height - LABELS - 12;
  const first = data[0], last = data[data.length - 1];
  const hi = Math.max(...data.map((d) => d.value)), lo = Math.min(...data.map((d) => d.value));
  const y = (v: number) => (hi === lo ? (top + bottom) / 2 : bottom - ((v - lo) / (hi - lo)) * (bottom - top));
  return (
    <Frame height={height} label={describe("Patrimônio líquido por dia", data.length > 6 ? [first, data[Math.floor(data.length / 2)], last] : data)}>
      {(width, at) => {
        const x = (t: number) => side + ((t - first.t) / (last.t - first.t)) * (width - side * 2);
        const near = at === null ? null : data.reduce((a, b) => (Math.abs(x(b.t) - at * width) < Math.abs(x(a.t) - at * width) ? b : a));
        return (
          <>
            <svg width={width} height={height} aria-hidden="true">
              {lo < 0 && hi > 0 && <line x1={side} x2={width - side} y1={y(0)} y2={y(0)} stroke="var(--line)" />}
              {near && <line x1={x(near.t)} x2={x(near.t)} y1={10} y2={height - LABELS} stroke="var(--line)" />}
              <polyline points={data.map((d) => `${x(d.t).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              {data.map((d) => <circle key={d.t} cx={x(d.t)} cy={y(d.value)} r={d === near ? 5 : 4} fill="var(--accent)" stroke="var(--panel)" strokeWidth={2} />)}
            </svg>
            <span className="tick first">{first.label}</span>
            <span className="tick last">{last.label}</span>
            {near && <Tip d={near} x={x(near.t)} y={10} width={width} />}
          </>
        );
      }}
    </Frame>
  );
}
