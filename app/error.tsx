"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card empty" role="alert">
      <h1>Algo deu errado</h1>
      <p className="muted">{error.message && !error.digest ? error.message : "Não foi possível carregar esta página."}</p>
      <button onClick={reset}>Tentar de novo</button>
    </div>
  );
}
