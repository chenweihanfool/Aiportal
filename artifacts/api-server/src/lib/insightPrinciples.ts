// 判準的「說歪了」：本文驗證（純函式，路由與測試共用）。只新增，不修改、不刪除。
export { parseAfter } from "./knowledgeCorrections";

export const NOTE_MAX = 200;
const PRINCIPLE_ID = /^P[0-9]{1,4}$/;
const ALLOWED_KEYS = ["principleId", "text"] as const;

export interface ParsedNoteBody {
  principleId: string;
  text: string;
}

/** POST body 驗證：回正規化物件，或回錯誤訊息字串（400）。只接受 principleId、text 兩個鍵。 */
export function parseNoteBody(body: unknown): ParsedNoteBody | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "body 必須是物件";
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).find((k) => !(ALLOWED_KEYS as readonly string[]).includes(k));
  if (extra !== undefined) return `不接受的欄位：${extra}`;
  const principleId = b["principleId"];
  if (typeof principleId !== "string" || !PRINCIPLE_ID.test(principleId)) return "principleId 必須是 P 加 1～4 位數字";
  if (typeof b["text"] !== "string") return "text 必須是字串";
  // 換行、控制字元與連續空白壓成一格：這句話會原樣放進管線的提示；NUL 存進 Postgres text 會報錯
  const text = b["text"].replace(/[\s\p{Cc}]+/gu, " ").trim();
  if (text === "") return "text 不可空白";
  if (text.length > NOTE_MAX) return `text 最多 ${NOTE_MAX} 字`;
  return { principleId, text };
}
