// 大宗花費門檻與上限的讀寫：存在 portal_settings 的 spend-rule，一年一筆。計算規則見 spendRule.ts。
import { db, feedSnapshotTable, portalSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { taipeiDateString } from "./summarySources";
import { assetsOf, locksOf, nextLocks, spendFeedOf, type SpendLocks } from "./spendRule";

const KEY = "spend-rule";

export async function loadSpendLocks(): Promise<SpendLocks> {
  const [row] = await db.select().from(portalSettingsTable).where(eq(portalSettingsTable.key, KEY)).limit(1);
  return locksOf(row?.value);
}

/** data＝剛抓到的 pf-cwh 摘要。抓不到總資產就不動已經鎖住的 */
export async function refreshSpendRule(data: unknown, now = new Date()): Promise<void> {
  const assets = assetsOf(data);
  if (assets === null) return;
  const [cur, [feed]] = await Promise.all([
    loadSpendLocks(),
    db.select({ payload: feedSnapshotTable.payload }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "big-spend")).limit(1),
  ]);
  const value = nextLocks(cur, assets, spendFeedOf(feed?.payload), taipeiDateString(now));
  if (value === cur) return;
  await db.insert(portalSettingsTable).values({ key: KEY, value }).onConflictDoUpdate({ target: portalSettingsTable.key, set: { value, updatedAt: new Date() } });
}
