import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";

// HERMES's "事人雙實體" (event-person dual-entity) knowledge structure,
// 2026-09-03 — Events/*.md frontmatter is the single source of truth
// (`participants: [{person, role}]`); People/*.md is just a derived,
// script-maintained backlink cache on HERMES's own side, so this only ever
// stores the events array. People nodes, edges, and every derived metric
// (peopleCount, orphan ratio, most-active person, ...) are computed from
// `events` at read time in routes/hermesStatus.ts's GET handler — nothing
// here is pre-aggregated, so a schema/metric change never needs a backfill.
//
// 2026-09-16 — 架構擴大為「事人物三實體 + 案件脈絡層」（見 L1~L5 架構圖）。
// `case`（2026-09-14 v2.3.3 已加）跟這裡新加的 `objects` 都是 Events
// frontmatter 自己的欄位（`case: "[[案件名稱]]"`、`objects: [{object,
// object_type}]`），跟 participants 同樣直接躺在事件本身，所以案件節點／
// 物件節點／事件↔案件／事件↔物件邊全部沿用「只存 events，其他都在讀取時從
// events 反推」的既有原則，不需要另外掃 Cases/*.md 或 Objects/*.md 本身。
// - 唯一的例外是 `personRelations`（人↔人邊）：這是 People/*.md 的
//   `## 關係人物` 區塊記的東西，不是 Events 的欄位，Events 完全沒有
//   「人跟人怎麼認識」這種資訊，所以這塊沒有 events-derive 的替代方案，
//   只能單獨存一份 collect.ps1 從 People/*.md 掃出來的關聯陣列。
// - `cases` 只存 Cases/*.md frontmatter 的 name/status（11 個檔案，規模小、
//   格式穩定），單純是給案件節點補一個「目前狀態」的顯示用途，不是拓撲的
//   必要資料——就算這欄位是空的，案件節點還是能從 events 的 case 欄位反推
//   出來，只是狀態顯示不出來而已。
export const hermesGraphSnapshotTable = pgTable("hermes_graph_snapshot", {
  id: text("id").primaryKey().default("latest"),
  events: jsonb("events").$type<
    Array<{
      id: string;
      date: string; // YYYY-MM-DD
      title: string;
      caseNo: string | null;
      case: string | null; // 案件 wikilink 名（`case: "[[案件名]]"` 內的名字），判斷「真孤兒」與案件節點用
      location: string | null;
      status: string | null;
      tags: string[];
      participants: Array<{ person: string; role: string }>;
      objects: Array<{ object: string; objectType: string | null }>;
      // 2026-10 — 概念／方法（知識抽象層）：kb-pipeline 的 graph pusher 帶上來的
      // 管線合併後標準名。可選欄位——舊事件／舊版 pusher 沒有，讀取端一律容忍；
      // events 是 jsonb，所以不需要 DB migration。節點、eventCount、晉升旗標都在
      // GET /hermes-graph 讀取時反推（lib/hermesAbstractions.ts），不存。
      // 2026-10 — 事件檔的建立時間（ISO 8601，含時區）。可選欄位：舊版 pusher 沒有，讀取端一律容忍（日報「當日事件」
      // 時間軸才用；沒有就排在最後並明標無時間）。jsonb，不需 DB migration。
      createdAt?: string | null;
      // 2026-10-09 — 寫進日記那一行的時間（日記行首時戳；kb-pipeline kbcore/diary_time.py）。只有日記來源且對得回才有，
      // 時間軸優先顯示它；沒有就退回 createdAt（萃取時刻）。jsonb，不需 DB migration。
      writtenAt?: string | null;
      concepts?: Array<{ name: string; relation?: string }>;
      methods?: Array<{ name: string; relation?: string }>;
      // 2026-12 — 領域（work／life／system）：kb-pipeline pusher 從 Events frontmatter `domain:` 帶上來。可選欄位，jsonb 不需 migration；
      // GET /hermes-graph 輸出時經 sanitizeEventDomain 正規化，非三值一律 null。
      domain?: string | null;
    }>
  >(),
  personRelations: jsonb("person_relations").$type<
    Array<{ from: string; to: string; description: string }>
  >(),
  // taskState：kb-pipeline 的 case-task-state.py 依 Vikunja 專案封存狀態寫進案件頁的標記（進行中／已結案）；可選欄位，
  // 舊版 pusher／沒有標記的案件沒有它。jsonb，不需 DB migration；讀取端只做顯示（見 lib/caseTaskState.ts）。
  cases: jsonb("cases").$type<Array<{ name: string; status: string | null; taskState?: string | null }>>(),
  // 2026-09-19 — L5 轉型「圖譜編織層」：樞紐檔（People/Objects/Cases）新增
  // 「## 圖譜敘事」區塊（`L5-WEAVE：` 前綴，增補、永不收斂），「## 🧠 脈絡
  // 洞察」／Cases 的「## 🧠 案件脈絡與目前進度」則改成只放時效警報
  // （`L5：` 前綴）。跟 personRelations 同一種例外：這是樞紐檔本文才有的
  // 敘述文字，Events 完全沒有這個資訊，沒有 events-derive 的替代方案，只
  // 能單獨掃、單獨存。兩種前綴合併存成一個陣列（用 type 分辨），不是兩個
  // 欄位——圖譜敘事這層 2026-09-19 才剛啟用，目前 vault 裡幾乎是空的，只
  // 存這個欄位的話部署當下畫面什麼都不會有；合併現有的警報內容（23 則真
  // 實資料）進來，才有東西可以顯示，之後圖譜敘事開始寫也會自動混進同一個
  // 時間軸。collect.ps1 每個樞紐只送最新 20 則（見 collect.ps1 的說明），
  // 防止「永不收斂」的敘事量隨時間把整包 payload 撐大到頂到 body limit。
  hubNarratives: jsonb("hub_narratives").$type<
    Array<{
      hub: string; // 樞紐節點名稱（人名／案件名／物件名），跟 events.participants／case／objects.object 的名稱同一套 key
      kind: "person" | "case" | "object";
      date: string; // YYYY-MM-DD
      type: "weave" | "alert"; // weave = 圖譜敘事（L5-WEAVE，增補式編織），alert = 🧠 時效警報（L5）
      text: string;
    }>
  >(),
  // 2026-09-21 — L5 TASK D「樞紐觀察評價」：樞紐檔新增獨立「## 樞紐觀察評
  // 價」區塊（`L5-EVAL：` 前綴），跟「## 圖譜敘事」平行但語意相反——敘事是
  // 永不收斂的累積時間軸，這個是每輪整段覆寫的單一快照（第一人稱、≤300
  // 字，選取樞紐時顯示「目前為止的觀察評價」，不是時間軸項目）。collect.ps1
  // 只送每個樞紐最新一則（覆蓋語義下正常只有 0 或 1 則），不像 hubNarratives
  // 需要留 20 則歷史；跟 personRelations／hubNarratives 同一種例外，Events
  // 完全沒有這個資訊，只能單獨掃、單獨存。
  hubAssessments: jsonb("hub_assessments").$type<
    Array<{
      hub: string;
      kind: "person" | "case" | "object";
      date: string; // YYYY-MM-DD，L5 產出當天，不含 HH:MM
      text: string;
    }>
  >(),
  // 2026-10-03 — 人物「首次進入 vault」時間：{人名: ISO 時間}，kb-pipeline pusher 以 People/<名>.md 在 vault git 歷史中首次被加入的
  // 作者時間算出。給「最近新增 · 新人物」與 newPeopleThisWeek 用（原本取關聯事件的最早日期，L3 替舊事件補人時永遠不算新）。
  // 可選欄位：舊版 pusher／git 取不到時不帶，POST 端保留上一份；讀取端對沒有時間的人物退回舊規則。nullable jsonb，無需回填。
  peopleFirstSeen: jsonb("people_first_seen").$type<Record<string, string>>(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

export type HermesGraphSnapshotRow = typeof hermesGraphSnapshotTable.$inferSelect;
export type HermesGraphEvent = NonNullable<HermesGraphSnapshotRow["events"]>[number];
export type HermesGraphPersonRelation = NonNullable<HermesGraphSnapshotRow["personRelations"]>[number];
export type HermesGraphCaseMeta = NonNullable<HermesGraphSnapshotRow["cases"]>[number];
export type HermesGraphHubNarrative = NonNullable<HermesGraphSnapshotRow["hubNarratives"]>[number];
export type HermesGraphHubAssessment = NonNullable<HermesGraphSnapshotRow["hubAssessments"]>[number];
