import path from "node:path";

/** Onde ficam os dados do usuário (snapshot, regras, cartões, chats, extratos). Padrão: ./data */
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), "data");

/** De quantas em quantas horas o app sincroniza sozinho enquanto está ligado. */
export const syncEveryHours = () => Number(process.env.SYNC_INTERVAL_HOURS) || 6;
