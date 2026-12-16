export default function Loading() {
  return (
    <div className="grid" role="status">
      <span className="sr">Carregando…</span>
      <div className="skeleton" style={{ height: 230 }} />
      <div className="grid g2">
        <div className="skeleton" style={{ height: 260 }} />
        <div className="skeleton" style={{ height: 260 }} />
      </div>
    </div>
  );
}
