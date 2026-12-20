// 案件狀態回寫的驗證與整理（純函式，路由與測試共用）。
export const CASE_STATUSES = ["closed", "active"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
export const CASE_NAME_MAX = 200;

export interface ParsedCaseStatusBody {
  caseName: string;
  status: CaseStatus;
}

/** POST body 驗證：回正規化物件，或回錯誤訊息字串（400）。 */
export function parseCaseStatusBody(body: unknown): ParsedCaseStatusBody | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "body 必須是物件";
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).find((k) => k !== "caseName" && k !== "status");
  if (extra !== undefined) return `不接受的欄位：${extra}`;

  const rawName = b["caseName"];
  if (typeof rawName !== "string") return "caseName 必須是字串";
  const caseName = rawName.trim();
  if (caseName.length < 1 || caseName.length > CASE_NAME_MAX) return `caseName 必須是 1–${CASE_NAME_MAX} 字`;
  if (/[\r\n]/.test(caseName)) return "caseName 不可含換行";

  const status = b["status"];
  if (typeof status !== "string" || !(CASE_STATUSES as readonly string[]).includes(status)) return "status 必須是 closed 或 active";
  return { caseName, status: status as CaseStatus };
}

/** GET 的 after 參數：缺省為 0；只接受非負整數字串，其餘回錯誤訊息字串（400）。 */
export function parseAfter(value: unknown): number | string {
  if (value === undefined) return 0;
  if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return "after 必須是非負整數";
  const after = Number(value);
  if (!Number.isSafeInteger(after) || after > 2147483647) return "after 必須是非負整數";
  return after;
}

/** 每個 caseName 只留 id 最大的一筆，依 caseName 排序。 */
export function latestPerCase<T extends { id: number; caseName: string }>(rows: readonly T[]): T[] {
  const best = new Map<string, T>();
  for (const r of rows) {
    const cur = best.get(r.caseName);
    if (!cur || r.id > cur.id) best.set(r.caseName, r);
  }
  return [...best.values()].sort((a, b) => (a.caseName < b.caseName ? -1 : a.caseName > b.caseName ? 1 : 0));
}
