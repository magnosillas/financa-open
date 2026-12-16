import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card empty">
      <h1>Página não encontrada</h1>
      <p><Link href="/"><b>Voltar ao início</b></Link></p>
    </div>
  );
}
