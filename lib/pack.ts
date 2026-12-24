import { gunzipSync, gzipSync } from "node:zlib";

/**
 * Compacta o texto antes de criptografar (texto cifrado não comprime). Quem lê reconhece o gzip pelos dois primeiros bytes:
 * nenhum JSON nem texto em UTF-8 começa assim, então o que já estava gravado sem compactar continua abrindo igual.
 */
const MIN = 1024; // abaixo disso o ganho não paga o trabalho

export const packed = (b: Buffer) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;
export const pack = (text: string): Buffer => {
  const b = Buffer.from(text, "utf8");
  if (b.length < MIN) return b;
  const z = gzipSync(b);
  return z.length < b.length ? z : b;
};
export const unpack = (b: Buffer): string => (packed(b) ? gunzipSync(b) : b).toString("utf8");
