// 入口網設定。退休模式：開了之後關係面向加回廣度（規格 §D12），每次切換記日期。
import { db, portalSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

export interface RetiredSetting {
  on: boolean;
  /** 最近一次切換的日期（台北）；從沒切換過＝null */
  since: string | null;
  log: Array<{ date: string; on: boolean }>;
}

export function retiredOf(raw: unknown): RetiredSetting {
  const r = raw as { on?: unknown; since?: unknown; log?: unknown } | null | undefined;
  const log = Array.isArray(r?.log)
    ? (r.log as Array<{ date?: unknown; on?: unknown }>).flatMap((x) => (typeof x?.date === "string" && typeof x.on === "boolean" ? [{ date: x.date, on: x.on }] : []))
    : [];
  return { on: r?.on === true, since: typeof r?.since === "string" ? r.since : null, log };
}

/** 切換；同一天來回切只留最後一次，狀態沒變就原樣回 */
export function toggleRetired(cur: RetiredSetting, on: boolean, today: string): RetiredSetting {
  if (cur.on === on) return cur;
  return { on, since: today, log: [...cur.log.filter((x) => x.date !== today), { date: today, on }] };
}

export async function loadRetired(): Promise<RetiredSetting> {
  const [row] = await db.select().from(portalSettingsTable).where(eq(portalSettingsTable.key, "retired")).limit(1);
  return retiredOf(row?.value);
}

export async function saveRetired(value: RetiredSetting): Promise<void> {
  await db
    .insert(portalSettingsTable)
    .values({ key: "retired", value })
    .onConflictDoUpdate({ target: portalSettingsTable.key, set: { value, updatedAt: new Date() } });
}
