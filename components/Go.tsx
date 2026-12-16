import Link from "next/link";

/** Linha que abre a lista filtrada; sem href (modo demonstração) é só texto. */
export default function Go({ href, ...props }: { href?: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return href ? <Link href={href} {...props} className={`go ${props.className ?? ""}`} /> : <div {...props} />;
}
