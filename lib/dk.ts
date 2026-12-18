import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies, headers } from "next/headers";

/** Onde a chave de dados da pessoa chega: cookie do navegador (digitou a senha uma vez) ou header do app do Android. Nunca é gravada no servidor. */
export const DK_COOKIE = "fw_dk";
export const DK_HEADER = "x-data-key";

export class Locked extends Error {
  constructor() {
    super("Seus dados estão protegidos por senha. Digite a senha em Proteção dos dados.");
  }
}

const als = new AsyncLocalStorage<Buffer>();
export const withDataKey = <T>(dk: Buffer, fn: () => Promise<T>) => als.run(dk, fn);

const parse = (s: string | null | undefined) => {
  const b = s ? Buffer.from(s, "base64url") : null;
  return b?.length === 32 ? b : null;
};

export async function dataKey(): Promise<Buffer | null> {
  const x = als.getStore();
  if (x) return x;
  try {
    return parse((await cookies()).get(DK_COOKIE)?.value) ?? parse((await headers()).get(DK_HEADER));
  } catch {
    return null; // fora de uma requisição (cron, instrumentation)
  }
}
