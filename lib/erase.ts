import "server-only";
import { adminEnvEmails, me, removeUserUnchecked } from "./accounts";
import { setAccessEmail } from "./cfAccess";
import { kvPurgeTenant } from "./kv";
import { forgetMailBackup } from "./mailBackup";
import { withTenant } from "./tenant";
import { revokeWidgetTokenOf } from "./widget";

const clean = (e: string) => e.trim().toLowerCase();

/**
 * Apaga os dados de uma pessoa: banco (snapshot, regras, conversas, cofre, credenciais da Pluggy, avisos push) e o token do widget.
 * Pode a própria pessoa ou um administrador. `removeAccess` também a tira da lista de liberados (o administrador inicial, do
 * ADMIN_EMAILS, só perde os dados). Devolve se o acesso foi removido.
 */
export async function eraseUser(email: string, removeAccess: boolean): Promise<{ accessRemoved: boolean }> {
  const target = clean(email);
  const who = await me();
  if (!target.includes("@")) throw new Error("Pessoa inválida.");
  if (who.email !== target && !who.admin) throw new Error("Só o administrador apaga os dados de outra pessoa.");
  await withTenant("_system", () => revokeWidgetTokenOf(target));
  await forgetMailBackup(target);
  await withTenant(target, () => kvPurgeTenant(target));
  const protectedAdmin = adminEnvEmails().includes(target);
  if (removeAccess && !protectedAdmin) {
    await removeUserUnchecked(target);
    await setAccessEmail(target, false).catch(() => {}); // os dados já foram apagados; se o Cloudflare falhar, o app barra de qualquer forma
    return { accessRemoved: true };
  }
  return { accessRemoved: false };
}
