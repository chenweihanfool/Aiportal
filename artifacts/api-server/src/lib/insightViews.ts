// 人生觀的 ✓／✕：本文驗證（純函式，路由與測試共用）。只新增，不修改、不刪除。契約見 docs/insight-views-api.md。
export { parseAfter } from "./knowledgeCorrections";

const FACE_ID = /^V[0-9]{1,3}$/;
const PROPOSAL_ID = /^[a-z0-9]{6,16}$/;
const ALLOWED_KEYS = ["faceId", "proposalId", "verdict"] as const;

export interface ParsedVerdictBody {
  faceId: string;
  proposalId: string;
  verdict: "yes" | "no";
}

/** POST body 驗證：回正規化物件，或回錯誤訊息字串（400）。只接受 faceId、proposalId、verdict 三個鍵。 */
export function parseVerdictBody(body: unknown): ParsedVerdictBody | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "body 必須是物件";
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).find((k) => !(ALLOWED_KEYS as readonly string[]).includes(k));
  if (extra !== undefined) return `不接受的欄位：${extra}`;
  const { faceId, proposalId, verdict } = b;
  if (typeof faceId !== "string" || !FACE_ID.test(faceId)) return "faceId 必須是 V 加 1～3 位數字";
  if (typeof proposalId !== "string" || !PROPOSAL_ID.test(proposalId)) return "proposalId 必須是 6～16 個小寫英數";
  if (verdict !== "yes" && verdict !== "no") return "verdict 只能是 yes 或 no";
  return { faceId, proposalId, verdict };
}
