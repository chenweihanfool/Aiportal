import { Router, type Request, type Response } from "express";
import { db, hermesTimelineEntryTable, hermesGraphSnapshotTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { taipeiDateString } from "../lib/summarySources";
import { parseReportScore } from "../lib/reportScore";
import { resolveEventDate } from "../lib/eventDate";
import { versionedCache } from "../lib/versionedCache";
import {
  CHILD_LEVEL,
  buildChildren,
  buildList,
  isLevel,
  sortDayEvents,
  toChip,
  validateEntries,
  type EventRef,
  type ReportRow,
  type TimelineLevel,
} from "../lib/hermesTimeline";

const router = Router();

// 時間軸（日／週／月／季／年摘要）。資料由 HERMES 的 hermes-timeline-pusher.py 增量 upsert 進來；
// 前端在關係圖頁的「時間軸」分頁讀取。設計：kb-pipeline docs/timeline-design.md。
// 內容含個人日記衍生資料 → GET／POST 都走跟 hermes-graph 一樣的 admin-password 私領域閘。

const LIST_COLUMNS = {
  level: hermesTimelineEntryTable.level,
  periodKey: hermesTimelineEntryTable.periodKey,
  startDate: hermesTimelineEntryTable.startDate,
  endDate: hermesTimelineEntryTable.endDate,
  title: hermesTimelineEntryTable.title,
  summary: hermesTimelineEntryTable.summary,
  generation: hermesTimelineEntryTable.generation,
  rangeInferred: hermesTimelineEntryTable.rangeInferred,
  periodNote: hermesTimelineEntryTable.periodNote,
};

async function loadRows(level: TimelineLevel): Promise<ReportRow[]> {
  if (level !== "day") {
    const rows = await db.select(LIST_COLUMNS).from(hermesTimelineEntryTable).where(eq(hermesTimelineEntryTable.level, level));
    return rows as ReportRow[];
  }
  // 日級另取全文解析 📊 每日報告分數（只回分數，全文不進列表回應）
  const rows = await db.select({ ...LIST_COLUMNS, bodyMd: hermesTimelineEntryTable.bodyMd })
    .from(hermesTimelineEntryTable).where(eq(hermesTimelineEntryTable.level, level));
  return rows.map(({ bodyMd, ...r }) => ({ ...r, reportScore: parseReportScore(bodyMd) })) as ReportRow[];
}

// 事件整包有好幾千筆，清單與每一筆詳情都要用；快照沒有新推送就沿用上次整理好的，不要每個請求都重撈重算。
// 版本取文字形式，保留微秒。
const LATEST = eq(hermesGraphSnapshotTable.id, "latest");
const SNAPSHOT_VERSION = sql<string>`${hermesGraphSnapshotTable.computedAt}::text`;
const loadEvents = versionedCache<readonly EventRef[]>(
  async () => {
    const [snap] = await db.select({ version: SNAPSHOT_VERSION }).from(hermesGraphSnapshotTable).where(LATEST).limit(1);
    return snap?.version ?? null;
  },
  async () => {
    const [snap] = await db.select({ version: SNAPSHOT_VERSION, events: hermesGraphSnapshotTable.events }).from(hermesGraphSnapshotTable).where(LATEST).limit(1);
    if (!snap) return null;
    // 日期是 "null"／缺漏的事件用日記時戳、萃取時刻補一個日期，才排得進「當日事件」（lib/eventDate.ts）
    const value = (snap.events ?? []).map((e) => ({ id: e.id, date: resolveEventDate(e).date, title: e.title, createdAt: e.createdAt ?? null, writtenAt: e.writtenAt ?? null }));
    return { version: snap.version, value };
  },
  [],
);

router.post("/admin/hermes-timeline", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要管理員權限" });
  }
  const parsed = validateEntries(req.body);
  if (!parsed.ok) return res.status(400).json({ message: parsed.error });

  await db
    .insert(hermesTimelineEntryTable)
    .values(parsed.entries)
    .onConflictDoUpdate({
      target: [hermesTimelineEntryTable.level, hermesTimelineEntryTable.periodKey],
      set: {
        startDate: sql`excluded.start_date`,
        endDate: sql`excluded.end_date`,
        title: sql`excluded.title`,
        summary: sql`excluded.summary`,
        bodyMd: sql`excluded.body_md`,
        generation: sql`excluded.generation`,
        rangeInferred: sql`excluded.range_inferred`,
        periodNote: sql`excluded.period_note`,
        sourcePath: sql`excluded.source_path`,
        contentHash: sql`excluded.content_hash`,
        updatedAt: new Date(),
      },
    });
  return res.json({ success: true, upserted: parsed.entries.length });
});

// 列表：只回摘要（不含全文），游標分頁，新→舊。
router.get("/hermes-timeline", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }
  const level = req.query["level"] ?? "day";
  if (!isLevel(level)) return res.status(400).json({ message: "level 必須是 day／week／month／quarter／year" });
  const limitRaw = Number(req.query["limit"] ?? 30);
  const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 30;
  const cursor = typeof req.query["cursor"] === "string" ? req.query["cursor"] : null;

  const [rows, events] = await Promise.all([loadRows(level), loadEvents()]);
  const { items, nextCursor } = buildList({
    level, rows, events, today: taipeiDateString(new Date()), limit, cursor,
  });
  return res.json({ level, items, nextCursor });
});

// 單筆：含原文與下層期間（開對話框時才取）。
router.get("/hermes-timeline/:level/:periodKey", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }
  const level = String(req.params["level"]);
  const periodKey = String(req.params["periodKey"] ?? "");
  if (!isLevel(level) || !periodKey) return res.status(400).json({ message: "level／periodKey 不合法" });

  const [entry] = await db
    .select()
    .from(hermesTimelineEntryTable)
    .where(and(eq(hermesTimelineEntryTable.level, level), eq(hermesTimelineEntryTable.periodKey, periodKey)))
    .limit(1);

  const today = taipeiDateString(new Date());
  const events = await loadEvents();
  const childLevel = CHILD_LEVEL[level];

  if (!entry) {
    // 沒有日報的日子：只要當天有事件，仍可開啟（降級內容，明示 hasReport=false）
    if (level === "day") {
      const evs = events.filter((e) => e.date === periodKey && e.date <= today);
      if (evs.length > 0) {
        return res.json({
          level, periodKey, startDate: periodKey, endDate: periodKey, title: periodKey, summary: "", bodyMd: "",
          hasReport: false, rangeInferred: false, periodNote: null, generation: null,
          eventCount: evs.length, events: sortDayEvents(evs).map(toChip),
          reportScore: null, children: [],
        });
      }
    }
    return res.status(404).json({ message: "查無此期間" });
  }

  const evs = events.filter((e) => e.date >= entry.startDate && e.date <= entry.endDate && e.date <= today);
  const reportScore = level === "day" ? parseReportScore(entry.bodyMd) : null;
  const children = childLevel ? buildChildren(await loadRows(childLevel), entry.startDate, entry.endDate) : [];
  return res.json({
    level, periodKey, startDate: entry.startDate, endDate: entry.endDate, title: entry.title, summary: entry.summary,
    bodyMd: entry.bodyMd, hasReport: true, rangeInferred: entry.rangeInferred, periodNote: entry.periodNote,
    generation: entry.generation, eventCount: evs.length,
    events: level === "day" ? sortDayEvents(evs).map(toChip) : [],
    reportScore, children,
  });
});

export default router;
