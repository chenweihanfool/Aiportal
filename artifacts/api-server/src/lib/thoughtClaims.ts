// 思想脈絡候選句的 ✓／✕：本文驗證（純函式，路由與測試共用）。只新增，不修改、不刪除。契約見 docs/thought-context-api.md。
export { parseAfter } from "./knowledgeCorrections";

const CLAIM_ID = /^c[0-9a-f]{8}$/;
const ALLOWED_KEYS = ["claimId", "verdict"] as const;

export interface ParsedClaimVerdictBody {
  claimId: string;
  verdict: "yes" | "no";
}

/** POST body 驗證：回正規化物件，或回錯誤訊息字串（400）。只接受 claimId、verdict 兩個鍵。 */
export function parseClaimVerdictBody(body: unknown): ParsedClaimVerdictBody | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "body 必須是物件";
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).find((k) => !(ALLOWED_KEYS as readonly string[]).includes(k));
  if (extra !== undefined) return `不接受的欄位：${extra}`;
  const { claimId, verdict } = b;
  if (typeof claimId !== "string" || !CLAIM_ID.test(claimId)) return "claimId 必須是 c 加 8 位小寫十六進位";
  if (verdict !== "yes" && verdict !== "no") return "verdict 只能是 yes 或 no";
  return { claimId, verdict };
}
