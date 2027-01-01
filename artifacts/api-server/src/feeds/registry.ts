// 泛用 feed 的登記表：每種 feed 一個名字、一個版本、一份 JSON Schema（權威定義在這裡；
// 給推送端用的 JSON 檔放在 repo 根的 schemas/feeds/，由測試保證與這裡一致，見 registry.test.ts）。
// 新增一種資料：在 FEED_REGISTRY 加一筆、跑 `UPDATE_SCHEMAS=1 pnpm --filter @workspace/api-server test` 重新輸出 JSON 檔、
// 推送端用 kbcore.portal_push.push_feed(name, version, payload) 送。不需要新資料表、新路由。
// 改 schema 的規則：欄位只增不改；不相容的改動升 version（舊版本推送會被 409 擋下，直到推送端跟上）。
export const FEED_PAGES = ["一片海", "知識", "想法", "心得", "時間", "生活", "工作", "系統"] as const;
export type FeedPage = (typeof FEED_PAGES)[number];

export interface FeedDef {
  version: number;
  /** 給人看的中文名稱（不含英文代號；「AI」可以） */
  label: string;
  /** 使用者會在哪個頁面看到這份資料（決定推送健康的群組） */
  page: FeedPage;
  description: string;
  /** payload（JSON 序列化後）的位元組上限；預設 1 MiB */
  maxBytes?: number;
  schema: Record<string, unknown>;
}

export const FEED_NAME = /^[a-z][a-z0-9-]{1,39}$/;
export const DEFAULT_MAX_BYTES = 1024 * 1024;

// ── topics 的選用欄位 diagram（2026-11-08 起；知識頁的圖解資料）─────────────────────────────
// 契約見任務單 kb-diagram-schema：diagram 為 null 或 flow／timeline／map 三種物件之一。
// 跨欄位規則（id 唯一、邊兩端存在、lane/phase 在範圍內、end ≥ date、src ≤ 來源數、map 連線方向）
// JSON Schema 表達不了，由推送端與前端各自檢查。
const DIAGRAM_ID = { type: "string", pattern: "^[a-z0-9]{1,8}$" };
const DIAGRAM_DATE = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const DIAGRAM_SRC = { type: "array", minItems: 1, maxItems: 6, items: { type: "integer", minimum: 1 } };
// 節點共同欄位（flow 的 nodes、map 的 observations／frameworks／judgments）
const DIAGRAM_NODE = {
  type: "object",
  additionalProperties: false,
  required: ["id", "label", "src"],
  properties: {
    id: DIAGRAM_ID,
    label: { type: "string", minLength: 1, maxLength: 14 },
    sub: { type: "string", minLength: 0, maxLength: 24 },
    src: DIAGRAM_SRC,
    unknown: { type: "boolean" },
    ai: { type: "boolean" },
    note: { type: "string", minLength: 0, maxLength: 120 },
  },
};
const DIAGRAM_FLOW_NODE = {
  type: "object",
  additionalProperties: false,
  required: [...DIAGRAM_NODE.required, "lane", "phase", "shape"],
  properties: {
    ...DIAGRAM_NODE.properties,
    lane: { type: "integer", minimum: 0 },
    phase: { type: "integer", minimum: 0 },
    shape: { enum: ["step", "decision"] },
    pitfall: { type: "boolean" },
  },
};
const DIAGRAM_FLOW = {
  type: "object",
  additionalProperties: false,
  required: ["type", "version", "lanes", "phases", "nodes", "edges"],
  properties: {
    type: { const: "flow" },
    version: { const: 1 },
    lanes: { type: "array", minItems: 2, maxItems: 6, items: { type: "string", minLength: 1, maxLength: 8 } },
    phases: { type: "array", minItems: 2, maxItems: 8, items: { type: "string", minLength: 1, maxLength: 8 } },
    nodes: { type: "array", minItems: 3, maxItems: 20, items: DIAGRAM_FLOW_NODE },
    edges: {
      type: "array",
      minItems: 2,
      maxItems: 30,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to"],
        properties: {
          from: DIAGRAM_ID,
          to: DIAGRAM_ID,
          label: { type: "string", minLength: 0, maxLength: 10 },
          back: { type: "boolean" },
        },
      },
    },
  },
};
const DIAGRAM_TIMELINE = {
  type: "object",
  additionalProperties: false,
  required: ["type", "version", "tracks", "items"],
  properties: {
    type: { const: "timeline" },
    version: { const: 1 },
    tracks: {
      type: "array",
      minItems: 1,
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "label"],
        properties: {
          id: DIAGRAM_ID,
          label: { type: "string", minLength: 1, maxLength: 8 },
        },
      },
    },
    items: {
      type: "array",
      minItems: 1,
      maxItems: 80,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["track", "date", "label", "src"],
        properties: {
          track: DIAGRAM_ID,
          date: DIAGRAM_DATE,
          end: DIAGRAM_DATE,
          label: { type: "string", minLength: 1, maxLength: 14 },
          src: DIAGRAM_SRC,
          sub: { type: "string", minLength: 0, maxLength: 24 },
          note: { type: "string", minLength: 0, maxLength: 120 },
          ai: { type: "boolean" },
          unknown: { type: "boolean" },
        },
      },
    },
    metrics: {
      type: "array",
      minItems: 0,
      maxItems: 2,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "points"],
        properties: {
          label: { type: "string", minLength: 1, maxLength: 10 },
          unit: { type: "string", minLength: 0, maxLength: 6 },
          points: {
            type: "array",
            minItems: 2,
            maxItems: 40,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["date", "value", "src"],
              properties: {
                date: DIAGRAM_DATE,
                value: { type: "number" },
                src: DIAGRAM_SRC,
              },
            },
          },
        },
      },
    },
  },
};
const DIAGRAM_MAP = {
  type: "object",
  additionalProperties: false,
  required: ["type", "version", "core", "observations", "frameworks", "judgments", "links"],
  properties: {
    type: { const: "map" },
    version: { const: 1 },
    core: { type: "string", minLength: 1, maxLength: 24 },
    observations: { type: "array", minItems: 1, maxItems: 10, items: DIAGRAM_NODE },
    frameworks: { type: "array", minItems: 1, maxItems: 6, items: DIAGRAM_NODE },
    judgments: { type: "array", minItems: 1, maxItems: 10, items: DIAGRAM_NODE },
    links: {
      type: "array",
      minItems: 0,
      maxItems: 60,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to"],
        properties: { from: DIAGRAM_ID, to: DIAGRAM_ID },
      },
    },
  },
};
const DIAGRAM = { oneOf: [{ type: "null" }, DIAGRAM_FLOW, DIAGRAM_TIMELINE, DIAGRAM_MAP] };

// calendar-today 的時間欄位：全天事件用 YYYY-MM-DD，其餘 ISO 8601 且必須帶時區。
const CALENDAR_TIME = "^(\\d{4}-\\d{2}-\\d{2}|\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2})?(Z|[+-]\\d{2}:?\\d{2}))$";

// ── sea-world（一片海）的共同零件 ──────────────────────────────────────────────────────────
const SEA_DATE = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const SEA_DATE_OR_NULL = { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const SPEND_MONEY = { type: ["integer", "null"], minimum: 1, maximum: 1000000000 };
const seaText = (maxLength: number, minLength = 0) => ({ type: "string", minLength, maxLength });
const seaList = (items: unknown, maxItems: number) => ({ type: "array", maxItems, items });
const seaObj = (required: string[], properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required, properties });
const SEA_ID = { type: "string", pattern: "^[a-z][a-z0-9]{0,15}$" };
const SEA_STOP = { type: "string", pattern: "^[a-z][a-z0-9]{0,15}/[a-z][a-z0-9]{0,15}$" };
const SEA_NOTE = seaObj(["t", "from"], { t: seaText(600, 1), from: seaText(200) });
// tpl＝範本登記簿的 id（/api/templates/:id/file）；raw＝人類/ 之下的路徑（/api/hermes-raw）；where＝只說明放在哪，不能下載
const SEA_FILE = seaObj(["name", "kind"], {
  name: seaText(200, 1), kind: seaText(20, 1), ext: seaText(12), note: seaText(200), cat: seaText(60), ver: seaText(40),
  alias: seaList(seaText(80), 40), tpl: { type: "string", pattern: "^tpl_[0-9a-f]{10}$" }, raw: { type: "string", pattern: "^人類/", maxLength: 400 },
  href: { type: "string", pattern: "^https://", maxLength: 400 }, where: seaText(400),
});
const SEA_ROUTE_STOP = seaObj(["id", "name", "kind"], {
  id: SEA_ID, name: seaText(40, 1), kind: { enum: ["step", "fork", "end", "pier"] }, x: { type: "number" }, y: { type: "number" },
  how: seaList(SEA_NOTE, 40), watch: seaList(SEA_NOTE, 40), law: seaList(SEA_NOTE, 20), files: seaList(SEA_FILE, 60), heads: seaList(seaText(200), 40),
});
// ── case-judgments（案件裡的判斷）：用過的一次與接下來的一處 ──
const JUDGE_WORDS = { t: seaText(40, 1), case: seaText(200), stop: SEA_STOP, got: seaText(100), gotS: seaText(40), quote: seaText(200, 1), from: seaText(80, 1) };
const JUDGE_STEP = seaObj(["id", "d", "case", "ev", "stop", "role", "t", "met", "chose", "got", "gotS", "off", "quote", "from"], {
  ...JUDGE_WORDS, id: { type: "string", pattern: "^s\\d{1,4}$" }, d: SEA_DATE, ev: seaText(300, 1), role: { enum: ["born", "used", "changed", "kept", "other", "doubt"] }, met: seaText(100), chose: seaText(100, 1), off: seaText(40),
});
const JUDGE_NEXT = seaObj(["id", "d", "case", "stop", "role", "t", "got", "gotS", "quote", "from", "guess"], {
  ...JUDGE_WORDS, id: { type: "string", pattern: "^n\\d$" }, d: { type: "string", pattern: "^(\\d{4}-\\d{2}-\\d{2})?$" }, role: { enum: ["next", "owe"] }, guess: { type: "boolean" },
});
const SEA_PERIOD = seaObj(["id", "end", "t", "full"], { id: seaText(20, 1), end: SEA_DATE, t: seaText(400), full: seaText(2000) });

export const FEED_REGISTRY: Record<string, FeedDef> = {
  // 知識庫架構頁（#architecture）各節點的真實處理數字；推送端 kb-pipeline scripts/arch-stats-pusher.py（每 10 分鐘，只讀計算）。
  "kb-arch-stats": {
    version: 1,
    label: "知識庫架構",
    page: "知識",
    description: "知識庫架構頁各節點的處理數字：候選、已處理、待處理等（節點 id 對應 architectureData.ts）",
    maxBytes: 64 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "kb-arch-stats feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "nodes"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        nodes: {
          type: "object",
          maxProperties: 40,
          additionalProperties: {
            type: "object",
            additionalProperties: false,
            properties: {
              error: { type: "string", maxLength: 300 },
              metrics: {
                type: "array",
                maxItems: 12,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["label", "value"],
                  properties: {
                    label: { type: "string", minLength: 1, maxLength: 40 },
                    value: { type: ["number", "string"], maxLength: 80 },
                    hint: { type: "string", maxLength: 200 },
                    tone: { enum: ["warn", "crit"] },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  // 從容面板（#dim/calm）的任務甘特圖；推送端 kb-pipeline scripts/vikunja-gantt-pusher.py（每 10 分鐘，唯讀 Vikunja）。
  // 日期一律是台北日期 YYYY-MM-DD；選哪些任務見 kb-pipeline kbcore/task_gantt.py。
  "vikunja-gantt": {
    version: 1,
    label: "任務甘特圖",
    page: "工作",
    description: "從容面板的任務甘特圖：Vikunja 未完成與近期完成的任務（開始／結束／到期日）與所屬專案",
    maxBytes: 512 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "vikunja-gantt feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "baseUrl", "projects", "tasks"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        baseUrl: { type: "string", pattern: "^https?://", maxLength: 200 },
        doneDays: { type: "integer", minimum: 0, maximum: 366 },
        undatedOpen: { type: "integer", minimum: 0 },
        truncated: { type: "integer", minimum: 0 },
        projects: {
          type: "array",
          maxItems: 300,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "title"],
            properties: {
              id: { type: "integer", minimum: 1 },
              title: { type: "string", maxLength: 120 },
              color: { type: ["string", "null"], pattern: "^#[0-9a-f]{6}$" },
            },
          },
        },
        tasks: {
          type: "array",
          maxItems: 500,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "title", "projectId", "done"],
            properties: {
              id: { type: "integer", minimum: 1 },
              title: { type: "string", maxLength: 120 },
              projectId: { type: "integer", minimum: 1 },
              start: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              end: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              due: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              done: { type: "boolean" },
              doneAt: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              priority: { type: "integer", minimum: 0, maximum: 5 },
              percentDone: { type: "integer", minimum: 0, maximum: 100 },
            },
          },
        },
      },
    },
  },
  // 日／週／月／季／年報的里程碑（#timeline 報告的 🏁 卡）：每天完成幾項任務。推送端同一支 vikunja-gantt-pusher.py
  // （每 10 分鐘，唯讀 Vikunja；計數規則見 kb-pipeline kbcore/task_gantt.done_by_day）。只送有完成的日子；since＝最早一筆完成日。
  // titles（2026-10-30 起，選填）：最近約 400 天每天附任務標題（每天最多 30 筆），里程碑提示窗逐條列出；舊推送端不帶也照收。
  "tasks-done": {
    version: 1,
    label: "完成的任務",
    page: "工作",
    description: "每天完成幾項 Vikunja 任務（台北日期，只列有完成的日子；近期附任務標題），報告里程碑用",
    maxBytes: 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "tasks-done feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "since", "days"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        since: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        days: {
          type: "array",
          maxItems: 4000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["date", "count"],
            properties: {
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              count: { type: "integer", minimum: 1, maximum: 10000 },
              titles: { type: "array", maxItems: 30, items: { type: "string", maxLength: 120 } },
            },
          },
        },
      },
    },
  },
  // 🎮 玩樂面向的作品（幸福指數 v4，2026-11-29）：HERMES 從日記萃取玩過／看過的作品與評價換算的星數（推送端 kb-pipeline）。
  // 入口網另有自存的 play_works（使用者手動登記），兩者在 lib/playSource.ts 合併，同日同名以手動為準。
  works: {
    version: 1,
    label: "作品",
    page: "生活",
    description: "從日記萃取的作品體驗（遊戲、電影、影集、書、展演）與星數，玩樂面向用",
    maxBytes: 256 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "works feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "works"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        works: {
          type: "array",
          maxItems: 1000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["date", "title", "kind", "stars"],
            properties: {
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              title: { type: "string", minLength: 1, maxLength: 80 },
              kind: { enum: ["game", "movie", "series", "book", "show", "other"] },
              stars: { type: "integer", minimum: 1, maximum: 5 },
              quote: { type: "string", maxLength: 120 },
            },
          },
        },
        // 想玩想看（還沒玩）；date＝日記提到的那天。選填，2026-12-23 起
        wishes: {
          type: "array",
          maxItems: 200,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["date", "title", "kind"],
            properties: {
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              title: { type: "string", minLength: 1, maxLength: 80 },
              kind: { enum: ["game", "movie", "series", "book", "show", "other"] },
              releaseDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              closed: { type: "boolean" },
            },
          },
        },
      },
    },
  },
  // 首頁「陪伴」區塊：歷年今天、很久沒聯絡的人、每天有沒有和家人朋友互動。推送端 kb-pipeline scripts/companion-pusher.py
  // （每 10 分鐘，只讀知識庫索引與社交紀錄）。互動沒有列出同事類；socialDays 只列有互動的日子。
  companion: {
    version: 1,
    label: "家人朋友",
    page: "生活",
    description: "首頁陪伴區塊：歷年今天、很久沒聯絡的人、近 120 天每天的家人朋友互動，近一年逐人互動（性質、品質）",
    maxBytes: 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "companion feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "date", "onThisDay", "quietPeople", "socialDays"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        onThisDay: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["date", "kind", "title"],
            properties: {
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              kind: { enum: ["event", "report"] },
              title: { type: "string", minLength: 1, maxLength: 120 },
            },
          },
        },
        quietPeople: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "lastDate", "daysQuiet", "events"],
            properties: {
              name: { type: "string", minLength: 1, maxLength: 60 },
              lastDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              daysQuiet: { type: "integer", minimum: 0 },
              events: { type: "integer", minimum: 0 },  // 0＝只有社交紀錄、沒有事件連到人物頁（2026-11-07 起）
              lastEvent: { type: ["string", "null"], maxLength: 120 },
              usualGapDays: { type: ["integer", "null"], minimum: 1, maximum: 3650 },
              overdue: { type: "number", minimum: 0, maximum: 1000 },
            },
          },
        },
        // 幸福指數 v4（2026-11-29）：逐人逐日互動，公事性質不送；relationSince＝社交紀錄最早的日期。選填，舊推送端不帶也照收
        relationSince: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        relationDays: {
          type: "array",
          maxItems: 3000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["date", "name", "type", "nature", "quality", "category"],
            properties: {
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              name: { type: "string", minLength: 1, maxLength: 60 },
              type: { enum: ["face_to_face", "call", "text"] },
              nature: { enum: ["social", "mixed"] },
              quality: { enum: ["deep", "together", "help", "none", "intimate"] },
              category: { enum: ["family", "colleague", "other"] },
              // 6.3.0 選填：做了什麼、當天還有誰（關係頁燈上的剪影與短句）
              what: { type: "string", minLength: 1, maxLength: 60 },
              with: { type: "array", maxItems: 6, items: { type: "string", minLength: 1, maxLength: 60 } },
            },
          },
        },
        socialDays: {
          type: "array",
          maxItems: 130,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["date", "people"],
            properties: {
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              people: { type: "integer", minimum: 1 },
              names: { type: "array", maxItems: 20, items: { type: "string", maxLength: 60 } },
              types: {
                type: "object",
                additionalProperties: false,
                required: ["face_to_face", "call", "text"],
                properties: {
                  face_to_face: { type: "integer", minimum: 0 },
                  call: { type: "integer", minimum: 0 },
                  text: { type: "integer", minimum: 0 },
                },
              },
            },
          },
        },
      },
    },
  },
  // 原本只發 Telegram 的報告（目前是明日報告）。推送端 kb-pipeline scripts/report-publish.py，由報告班次呼叫；每種 key 留最近 7 份。
  "hermes-reports": {
    version: 1,
    label: "明日報告",
    page: "時間",
    description: "原本只發 Telegram 的 HERMES 報告（明日報告等），每種保留最近幾份",
    maxBytes: 512 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "hermes-reports feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "reports"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        reports: {
          type: "array",
          maxItems: 60,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["key", "title", "date", "bodyMd", "createdAt"],
            properties: {
              key: { type: "string", pattern: "^[a-z][a-z0-9-]{1,30}$" },
              title: { type: "string", minLength: 1, maxLength: 80 },
              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              bodyMd: { type: "string", minLength: 1, maxLength: 20000 },
              createdAt: { type: "string", minLength: 10, maxLength: 40 },
            },
          },
        },
      },
    },
  },
  // 知識頁（#knowledge）：知識庫自己長出來的主題（題目）、頁面內容、成長紀錄與相關題目。推送端 kb-pipeline 每週產生後推送（契約見 docs/feed-api.md）。
  // 欄位只增不改；body 是頁面四節的 markdown（來源標記為 ⟦n⟧ 腳註，n＝sources 的 1 起算位置）；2.75.0 起含知識樹 tree、每題 branch／path／monthCounts。
  // 2026-11-08 起每題多選用欄位 diagram（null 或 flow／timeline／map，見上方常數）。
  // maxBytes 4 MiB（2026-11-08 起）：既有正文預算約 1.5 MiB（1,572,864 位元組）＋ 64 題 × 一張上限尺寸的圖
  // （上限圖實測最大 27,630 位元組，64 張 1,768,320 位元組，加正文預算估算 3,341,184 位元組；見 topicsDiagram.test.ts 的估算斷言），在 4 MiB（4,194,304）以內；3 MiB 放不下。
  topics: {
    version: 1,
    label: "主題頁",
    page: "知識",
    description: "主題知識頁：知識庫自己長出來的題目、頁面內容、成長紀錄與相關題目",
    maxBytes: 4 * 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "topics feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "total", "published", "topics"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        total: { type: "integer", minimum: 0 },
        published: { type: "integer", minimum: 0 },
        tree: {
          type: "object",
          additionalProperties: false,
          required: ["domains"],
          properties: {
            domains: {
              type: "array",
              maxItems: 20,
              items: {
                type: "object",
                additionalProperties: false,
                required: ["id", "name", "branches"],
                properties: {
                  id: { type: "string", minLength: 1, maxLength: 40 },
                  name: { type: "string", maxLength: 40 },
                  branches: {
                    type: "array",
                    maxItems: 40,
                    items: {
                      type: "object",
                      additionalProperties: false,
                      required: ["id", "name", "topics"],
                      properties: {
                        id: { type: "string", minLength: 1, maxLength: 40 },
                        name: { type: "string", maxLength: 40 },
                        topics: { type: "array", maxItems: 300, items: { type: "string", minLength: 1, maxLength: 40 } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        topics: {
          type: "array",
          maxItems: 300,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "kind", "why", "firstSeen", "revision", "docs", "newDocs", "monthsSpan", "body", "growth", "sources", "related"],
            properties: {
              id: { type: "string", minLength: 1, maxLength: 40 },
              name: { type: "string", minLength: 1, maxLength: 60 },
              kind: { enum: ["concept", "method"] },
              why: { type: "string", maxLength: 200 },
              firstSeen: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              lastSeen: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              updated: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              revision: { type: "integer", minimum: 0 },
              docs: { type: "integer", minimum: 0 },
              newDocs: { type: "integer", minimum: 0 },
              monthsSpan: { type: "integer", minimum: 0 },
              firstMonth: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}$" },
              lastMonth: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}$" },
              branch: { type: ["string", "null"], maxLength: 40 },
              path: { type: "array", maxItems: 2, items: { type: "string", maxLength: 40 } },
              monthCounts: {
                type: "array",
                maxItems: 36,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["month", "count"],
                  properties: {
                    month: { type: "string", pattern: "^\\d{4}-\\d{2}$" },
                    count: { type: "integer", minimum: 0 },
                  },
                },
              },
              body: { type: ["string", "null"], maxLength: 13000 },
              growth: {
                type: "array",
                maxItems: 20,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["date", "text"],
                  properties: {
                    date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                    text: { type: "string", maxLength: 300 },
                  },
                },
              },
              sources: {
                type: "array",
                maxItems: 120,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "title"],
                  properties: {
                    id: { type: "string", minLength: 1, maxLength: 120 },
                    title: { type: "string", minLength: 1, maxLength: 200 },
                    month: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}$" },
                    // 以下三個為選填（v1 只加選填，舊 payload 不帶也合法）
                    type: { enum: ["pdf", "word", "excel", "image", "text", "diary", "note", "event", "other"] },
                    case: { type: ["string", "null"], maxLength: 60 },
                    date: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                  },
                },
              },
              related: {
                type: "array",
                maxItems: 5,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "name"],
                  properties: {
                    id: { type: "string", minLength: 1, maxLength: 40 },
                    name: { type: "string", minLength: 1, maxLength: 60 },
                    sharedDocs: { type: "integer", minimum: 0 },
                    sharedCases: { type: "integer", minimum: 0 },
                  },
                },
              },
              // 選填：知識頁的圖解資料（2026-11-08 起）；舊推送不帶也合法。
              diagram: DIAGRAM,
              // 選填：頁面上的每一條與統計、已套用的更正（2026-11-12 起）；舊推送不帶也合法。
              claims: {
                type: "array",
                maxItems: 300,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "section", "status", "origin", "pinned", "firstSeen", "lastChanged", "text"],
                  properties: {
                    id: { type: "string", pattern: "^c[0-9]{3,5}$" },
                    section: { type: "string", minLength: 1, maxLength: 40 },
                    status: { type: "string", enum: ["active", "disputed"] },
                    origin: { type: "string", enum: ["model", "user"] },
                    pinned: { type: "boolean" },
                    firstSeen: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
                    lastChanged: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
                    text: { type: "string", minLength: 1, maxLength: 2000 },
                  },
                },
              },
              claimStats: {
                type: "object",
                additionalProperties: false,
                required: ["active", "retired", "disputed", "user"],
                properties: {
                  active: { type: "integer", minimum: 0 },
                  retired: { type: "integer", minimum: 0 },
                  disputed: { type: "integer", minimum: 0 },
                  user: { type: "integer", minimum: 0 },
                },
              },
              appliedCorrections: { type: "array", maxItems: 200, items: { type: "integer", minimum: 1 } },
              // 選填：方法頁步驟卡（2026-11-19 起）；空頁不帶也合法。
              business: {
                oneOf: [
                  { type: "null" },
                  { type: "string", minLength: 1, maxLength: 20 },
                ],
              },
              steps: {
                type: "array",
                maxItems: 30,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "title", "claim", "node", "docs", "why", "cases"],
                  properties: {
                    id: { type: "string", pattern: "^s[0-9]{1,2}$" },
                    title: { type: "string", minLength: 1, maxLength: 30 },
                    claim: { type: "string", pattern: "^c[0-9]{3,5}$" },
                    node: {
                      oneOf: [
                        { type: "null" },
                        { type: "string", pattern: "^[a-z0-9]{1,8}$" },
                      ],
                    },
                    docs: {
                      type: "array",
                      maxItems: 6,
                      items: {
                        type: "object",
                        additionalProperties: false,
                        required: ["templateId", "family", "docType", "role", "score", "others", "evidence"],
                        properties: {
                          templateId: { type: "string", pattern: "^tpl_[0-9a-f]{10}$" },
                          family: { type: "string", minLength: 1, maxLength: 60 },
                          docType: { enum: ["函", "簽", "書函", "公告", "便簽", "其他公文", "圖表", "表單", "其他"] },
                          role: { enum: ["公文", "圖表", "表單"] },
                          score: { type: "number", minimum: 0, maximum: 1 },
                          others: { type: "integer", minimum: 0, maximum: 99 },
                          evidence: { type: "array", maxItems: 3, items: { type: "string", minLength: 1, maxLength: 60 } },
                        },
                      },
                    },
                    why: {
                      type: "object",
                      additionalProperties: false,
                      required: ["rules", "insights", "pitfalls"],
                      properties: {
                        rules: {
                          type: "array",
                          maxItems: 3,
                          items: {
                            type: "object",
                            additionalProperties: false,
                            required: ["text", "article", "claim", "src"],
                            properties: {
                              text: { type: "string", minLength: 1, maxLength: 120 },
                              article: { type: "string", pattern: "^第[0-9]{1,4}條(之[0-9]{1,2})?$" },
                              claim: { type: "string", pattern: "^c[0-9]{3,5}$" },
                              src: { type: "integer", minimum: 1, maximum: 80 },
                            },
                          },
                        },
                        insights: {
                          type: "array",
                          maxItems: 2,
                          items: {
                            type: "object",
                            additionalProperties: false,
                            required: ["insightId", "quote", "date"],
                            properties: {
                              insightId: { type: "string", pattern: "^INS-\\d{4}-\\d{2}-\\d{2}-[0-9a-f]{8}$" },
                              quote: { type: "string", minLength: 1, maxLength: 80 },
                              date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                            },
                          },
                        },
                        pitfalls: {
                          type: "array",
                          maxItems: 3,
                          items: {
                            type: "object",
                            additionalProperties: false,
                            required: ["text", "claim", "case"],
                            properties: {
                              text: { type: "string", minLength: 1, maxLength: 120 },
                              claim: { type: "string", pattern: "^c[0-9]{3,5}$" },
                              case: {
                                oneOf: [
                                  { type: "null" },
                                  { type: "string", minLength: 1, maxLength: 60 },
                                ],
                              },
                            },
                          },
                        },
                      },
                    },
                    cases: {
                      type: "array",
                      maxItems: 8,
                      items: {
                        type: "object",
                        additionalProperties: false,
                        required: ["case", "date"],
                        properties: {
                          case: { type: "string", minLength: 1, maxLength: 60 },
                          date: {
                            oneOf: [
                              { type: "null" },
                              { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                            ],
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  // 首頁主動推播主題知識：「今天」卡、明日報告區塊（依報告日）、陪伴區塊的「一年前的這時候」。
  // 推送端 kb-pipeline vikunja-gantt-pusher.py（每 10 分鐘）；matches 只有今天與明天（forDate＝date 或 date+1），recall 為週期喚回。
  // 2026-11-13 起的選填欄位：matches 每筆可帶 why／at／matchedBy／caseName、頂層可帶 resumes（上限 8→16；
  // 舊 payload 不帶這些仍合法，v1 不升版）。
  "topic-nudges": {
    version: 1,
    label: "今日推播",
    page: "生活",
    description: "首頁主動推播主題知識：今明兩天任務／日記相關的知識頁、去年同期喚回",
    maxBytes: 64 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "topic-nudges feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "date", "matches", "recall"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        matches: {
          type: "array",
          maxItems: 16,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["forDate", "topicId", "name", "path", "published", "point", "triggers", "score"],
            properties: {
              forDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              topicId: { type: "string", minLength: 1, maxLength: 40 },
              name: { type: "string", minLength: 1, maxLength: 80 },
              path: { type: "array", maxItems: 2, items: { type: "string", minLength: 1, maxLength: 40 } },
              published: { type: "boolean" },
              point: { type: "string", minLength: 0, maxLength: 120 },
              triggers: {
                type: "array",
                minItems: 1,
                maxItems: 5,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["kind", "title", "due"],
                  properties: {
                    kind: { enum: ["task", "diary"] },
                    title: { type: "string", minLength: 1, maxLength: 120 },
                    due: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                  },
                },
              },
              score: { type: "integer", minimum: 0, maximum: 100 },
              // 以下四個為選填（2026-11-13 起；舊推送不帶也合法）。
              why: { type: "string", minLength: 1, maxLength: 160 },
              at: { type: ["string", "null"], pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" },
              matchedBy: { enum: ["case", "terms"] },
              caseName: { type: ["string", "null"], minLength: 1, maxLength: 80 },
            },
          },
        },
        recall: {
          type: "array",
          maxItems: 3,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["topicId", "name", "path", "published", "point", "reason", "lastMonth", "years"],
            properties: {
              topicId: { type: "string", minLength: 1, maxLength: 40 },
              name: { type: "string", minLength: 1, maxLength: 80 },
              path: { type: "array", maxItems: 2, items: { type: "string", minLength: 1, maxLength: 40 } },
              published: { type: "boolean" },
              point: { type: "string", minLength: 0, maxLength: 120 },
              reason: { type: "string", minLength: 1, maxLength: 80 },
              lastMonth: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}$" },
              years: { type: "array", maxItems: 10, items: { type: "integer", minimum: 2000, maximum: 2100 } },
            },
          },
        },
        // 選填（2026-11-13 起）：今日 resume 卡；舊推送不帶也合法。
        resumes: {
          type: "array",
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["forDate", "at", "caseName", "quietDays", "why", "events"],
            properties: {
              forDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              at: { type: ["string", "null"], pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" },
              caseName: { type: "string", minLength: 1, maxLength: 80 },
              quietDays: { type: "integer", minimum: 0 },
              why: { type: "string", minLength: 1, maxLength: 160 },
              events: {
                type: "array",
                maxItems: 3,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["date", "title"],
                  properties: {
                    date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                    title: { type: "string", minLength: 1, maxLength: 120 },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  // 首頁「今天的行程」卡片：只收標題、開始／結束時間、地點文字，不含與會者、描述、會議連結（私領域才看得到）。
  // 推送端與前端卡片另行施工；日期一律是台北日期 YYYY-MM-DD。
  "calendar-today": {
    version: 1,
    label: "今天的行程",
    page: "時間",
    description: "今天的行程：只有標題、開始／結束時間、地點文字；不含與會者、描述、會議連結（台北日期）",
    maxBytes: 64 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "calendar-today feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "date", "events"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        events: {
          type: "array",
          maxItems: 50,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["start", "end", "allDay", "title", "location"],
            properties: {
              start: { type: "string", pattern: CALENDAR_TIME },
              end: { type: ["string", "null"], pattern: CALENDAR_TIME },
              allDay: { type: "boolean" },
              title: { type: "string", minLength: 1, maxLength: 120 },
              location: { type: ["string", "null"], maxLength: 120 },
            },
          },
        },
      },
    },
  },
  // 公文範本索引（3.9.0）：檔案本身在家中 NAS 的唯讀掛載（root＋rel），這裡只送索引。
  // 推送端 kb-pipeline 掃描範本資料夾後推送；下載走 GET /api/templates/:id/file（TEMPLATE_ROOTS 對照根目錄代號）。
  templates: {
    version: 1,
    label: "公文範本",
    page: "知識",
    description: "公文範本索引：檔名、家族、類別、文件類型、版本、別名與檔案位置（root＋rel），供搜尋與下載",
    maxBytes: 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "templates feed v1",
      type: "object",
      additionalProperties: false,
      required: ["computedAt", "total", "problems", "templates"],
      properties: {
        computedAt: { type: "string", minLength: 10, maxLength: 40 },
        total: { type: "integer", minimum: 0 },
        problems: { type: "integer", minimum: 0 },
        templates: {
          type: "array",
          maxItems: 1000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "family", "category", "docType", "subject", "version", "latest", "aliases", "root", "rel", "ext", "size", "copies"],
            properties: {
              id: { type: "string", pattern: "^tpl_[0-9a-f]{10}$" },
              name: { type: "string", minLength: 1, maxLength: 120 },
              family: { type: "string", minLength: 1, maxLength: 60 },
              category: { type: "string", minLength: 1, maxLength: 20 },
              docType: { enum: ["函", "簽", "書函", "公告", "便簽", "其他公文", "圖表", "表單", "其他"] },
              subject: { type: ["string", "null"], maxLength: 200 },
              version: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              latest: { type: "boolean" },
              aliases: { type: "array", maxItems: 20, items: { type: "string", minLength: 1, maxLength: 20 } },
              root: { type: "string", pattern: "^[a-z][a-z0-9-]{0,19}$" },
              rel: { type: "string", minLength: 1, maxLength: 260 },
              ext: { enum: ["json", "docx", "doc", "odt", "pdf", "xlsx"] },
              size: { type: "integer", minimum: 0 },
              copies: { type: "integer", minimum: 1 },
            },
          },
        },
      },
    },
  },
  // 想法地圖（2026-11-29）：每則想法歸哪條脈絡、想法之間的關聯。推送端 kb-pipeline idea-map-pusher.py；
  // 使用者的 ✓／✕ 走既有的 /api/insights/weave/verdicts（項目 id R-…）。想法本文仍走 /api/hermes-ideas。
  "idea-map": {
    version: 1,
    label: "想法地圖",
    page: "想法",
    description: "想法地圖：脈絡、想法歸屬與關聯（kb-pipeline，內容有變才推）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "idea-map v1：想法地圖（脈絡／歸屬／關聯）",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "threads", "places", "links"],
      definitions: {
        idea: { type: "string", pattern: "^IDEA-[0-9]{4,}$" },
        thread: { type: "string", pattern: "^[a-z][a-z0-9]{1,15}$" },
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      },
      properties: {
        generatedAt: { $ref: "#/definitions/date" },
        threads: {
          type: "array",
          maxItems: 40,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name"],
            properties: { id: { $ref: "#/definitions/thread" }, name: { type: "string", minLength: 1, maxLength: 20 } },
          },
        },
        places: {
          type: "array",
          maxItems: 5000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["idea", "thread"],
            properties: { idea: { $ref: "#/definitions/idea" }, thread: { $ref: "#/definitions/thread" } },
          },
        },
        links: {
          type: "array",
          maxItems: 6000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "a", "b", "kind", "text", "src", "status", "since"],
            properties: {
              id: { type: "string", pattern: "^R-[0-9a-f]{8}$" },
              a: { $ref: "#/definitions/idea" },
              b: { $ref: "#/definitions/idea" },
              kind: { type: "string", enum: ["grow", "fork", "replace", "merge", "echo"] },
              text: { type: "string", minLength: 1, maxLength: 60 },
              src: { type: "string", enum: ["rec", "ai"] },
              status: { type: "string", enum: ["proposed", "confirmed", "rejected"] },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
      },
    },
  },
  // 可能的想法（2026-11-29）：一則想法＋一則心得＋一項知識撞出來的卡片。推送端 kb-pipeline idea-collisions-pusher.py；
  // 使用者只能收下（ok）或取消收下（undo），走 /api/insights/weave/verdicts（項目 id X-…），沒有否決。
  "idea-collisions": {
    version: 1,
    label: "想法碰撞",
    page: "想法",
    description: "可能的想法：想法×心得×知識撞出來的卡片（kb-pipeline，內容有變才推）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "idea-collisions v1：可能的想法",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "cards"],
      definitions: {
        idea: { type: "string", pattern: "^IDEA-[0-9]{4,}$" },
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        short: { type: "string", minLength: 1, maxLength: 200 },
        long: { type: "string", minLength: 1, maxLength: 400 },
      },
      properties: {
        generatedAt: { $ref: "#/definitions/date" },
        cards: {
          type: "array",
          maxItems: 3000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "title", "why", "idea", "step", "risk", "since", "accepted", "source", "insight", "kb"],
            properties: {
              id: { type: "string", pattern: "^X-[0-9a-f]{8}$" },
              title: { type: "string", minLength: 1, maxLength: 60 },
              why: { $ref: "#/definitions/long" },
              idea: { $ref: "#/definitions/long" },
              step: { $ref: "#/definitions/short" },
              risk: { $ref: "#/definitions/short" },
              since: { $ref: "#/definitions/date" },
              accepted: { type: "boolean" },
              source: { $ref: "#/definitions/idea" },
              ideaId: { $ref: "#/definitions/idea" },
              insight: {
                type: "object",
                additionalProperties: false,
                required: ["id", "date", "quote", "verbatim"],
                properties: {
                  id: { type: "string", pattern: "^INS-[0-9A-Za-z-]+$", maxLength: 60 },
                  date: { $ref: "#/definitions/date" },
                  quote: { $ref: "#/definitions/short" },
                  verbatim: { type: "boolean" },
                },
              },
              kb: {
                type: "object",
                additionalProperties: false,
                required: ["name", "quote", "gap"],
                properties: {
                  name: { $ref: "#/definitions/short" },
                  quote: { $ref: "#/definitions/short" },
                  gap: { type: "boolean" },
                  topic: { type: "string", pattern: "^T[0-9]{8}-[0-9]{2,}$" },
                  claim: { type: "string", pattern: "^c[0-9]{3,}$" },
                  excerpt: { $ref: "#/definitions/long" },
                },
              },
              resurfaced: {
                type: "object",
                additionalProperties: false,
                required: ["at", "reason"],
                properties: { at: { $ref: "#/definitions/date" }, reason: { $ref: "#/definitions/short" } },
              },
            },
          },
        },
      },
    },
  },
  // 我的人生觀（2026-12-03）：判準往上收成幾個人生面向，每個面向一句主張；主張只在使用者按 ✓ 後才換字。
  // ✓／✕ 另外走 GET／POST /api/insights/views/verdicts（只新增，管線拉回去套用）。契約見 docs/insight-views-api.md。
  "insight-views": {
    version: 1,
    label: "人生觀",
    page: "心得",
    description: "我的人生觀：判準收成的人生面向主張與待判新版（kb-pipeline 每天）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "insight-views v1：我的人生觀",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "basis", "faces", "thin", "notView", "unassigned", "lastRun"],
      definitions: {
        insId: { type: "string", pattern: "^INS-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{8}$" },
        pid: { type: "string", pattern: "^P[0-9]{1,4}$" },
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        main: { type: "string", minLength: 1, maxLength: 60 },
        ev: { type: "array", maxItems: 80, items: { $ref: "#/definitions/insId" } },
        round: {
          type: "object",
          additionalProperties: false,
          required: ["date", "act", "text", "why", "ev", "by"],
          properties: {
            date: { $ref: "#/definitions/date" },
            act: { type: "string", minLength: 1, maxLength: 10 },
            text: { type: "string", maxLength: 60 },
            why: { type: "string", maxLength: 300 },
            ev: { $ref: "#/definitions/ev" },
            by: { type: "string", maxLength: 10 },
          },
        },
        tension: {
          type: "object",
          additionalProperties: false,
          required: ["title", "text", "ev"],
          properties: { title: { type: "string", maxLength: 20 }, text: { type: "string", maxLength: 200 }, ev: { $ref: "#/definitions/ev" } },
        },
        principle: {
          type: "object",
          additionalProperties: false,
          required: ["id", "name", "text"],
          properties: { id: { $ref: "#/definitions/pid" }, name: { type: "string", minLength: 1, maxLength: 10 }, text: { $ref: "#/definitions/main" } },
        },
      },
      properties: {
        generatedAt: { $ref: "#/definitions/date" },
        basis: {
          type: "object",
          additionalProperties: false,
          required: ["insights", "used"],
          properties: { insights: { type: "integer", minimum: 0 }, used: { type: "integer", minimum: 0 } },
        },
        faces: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "sub", "state", "claim", "rounds", "tension", "principles", "ev", "proposal"],
            properties: {
              id: { type: "string", pattern: "^V[0-9]{1,3}$" },
              name: { type: "string", minLength: 1, maxLength: 6 },
              sub: { type: "string", maxLength: 16 },
              state: { type: "string", maxLength: 10 },
              claim: { $ref: "#/definitions/main" },
              // 一輪：text 空字串＝這輪沒有改字；by＝「你點頭」是使用者 ✓ 後換上的，空字串是起始時的試寫
              rounds: { type: "array", minItems: 1, maxItems: 40, items: { $ref: "#/definitions/round" } },
              tension: { $ref: "#/definitions/tension" },
              principles: { type: "array", maxItems: 9, items: { $ref: "#/definitions/principle" } },
              ev: { $ref: "#/definitions/ev" },
              // 待使用者判斷的新版：只有 ✓ 之後才會成為主張
              proposal: {
                anyOf: [
                  { type: "null" },
                  {
                    type: "object",
                    additionalProperties: false,
                    required: ["id", "date", "act", "text", "why", "ev", "by", "tension"],
                    properties: {
                      id: { type: "string", pattern: "^[a-z0-9]{6,16}$" },
                      date: { $ref: "#/definitions/date" },
                      act: { type: "string", minLength: 1, maxLength: 10 },
                      text: { $ref: "#/definitions/main" },
                      why: { type: "string", maxLength: 300 },
                      ev: { $ref: "#/definitions/ev" },
                      by: { type: "string", maxLength: 10 },
                      tension: { anyOf: [{ type: "null" }, { $ref: "#/definitions/tension" }] },
                    },
                  },
                ],
              },
            },
          },
        },
        thin: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "note", "ev"],
            properties: { name: { type: "string", minLength: 1, maxLength: 6 }, note: { type: "string", maxLength: 200 }, ev: { $ref: "#/definitions/ev" } },
          },
        },
        notView: { $ref: "#/definitions/ev" },
        unassigned: { type: "array", maxItems: 12, items: { $ref: "#/definitions/principle" } },
        lastRun: {
          anyOf: [
            { type: "null" },
            {
              type: "object",
              additionalProperties: false,
              required: ["at", "notes"],
              properties: {
                at: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$" },
                notes: { type: "array", maxItems: 30, items: { type: "string", maxLength: 200 } },
              },
            },
          ],
        },
      },
    },
  },
  // 思想脈絡（2026-12-10）：想法從哪來、哪些會落地、怎麼思考、對外留下什麼、傳遞出的思想（kb-pipeline 每週整理、portal-sync 推送）。
  // 候選句的 ✓／✕ 另外走 GET／POST /api/thought/claims/verdicts（只新增，管線拉回去套用）。契約見 docs/thought-context-api.md。
  "thought-context": {
    version: 1,
    label: "思想脈絡",
    page: "想法",
    description: "思想脈絡：想法來源、落地率、思考動作、公開作品與候選句（kb-pipeline 每週）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "thought-context v1：思想脈絡",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "updatedAt", "trackSince", "sources", "kpi", "byOrigin", "byEffort", "months", "ideas", "returns", "moves", "repos", "claims"],
      definitions: {
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        month: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}$" },
        src: { type: "string", enum: ["A", "B", "C", "D", "E", "F"] },
        srcOrUnknown: { type: "string", enum: ["A", "B", "C", "D", "E", "F", "?"] },
        ideaId: { type: "string", pattern: "^IDEA-[0-9]{4,}$" },
        count: { type: "integer", minimum: 0 },
        stat: {
          type: "object",
          additionalProperties: false,
          required: ["total", "land", "drop", "open", "rate"],
          properties: {
            total: { $ref: "#/definitions/count" },
            land: { $ref: "#/definitions/count" },
            drop: { $ref: "#/definitions/count" },
            open: { $ref: "#/definitions/count" },
            rate: { type: "integer", minimum: 0, maximum: 100 },
          },
        },
      },
      properties: {
        generatedAt: { $ref: "#/definitions/date" },
        updatedAt: { $ref: "#/definitions/date" },
        trackSince: { $ref: "#/definitions/date" },
        sources: {
          type: "array",
          minItems: 6,
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["k", "name", "d"],
            properties: {
              k: { $ref: "#/definitions/src" },
              name: { type: "string", minLength: 1, maxLength: 8 },
              d: { type: "string", maxLength: 30 },
            },
          },
        },
        kpi: {
          type: "object",
          additionalProperties: false,
          required: ["ideas", "land", "medianDays", "sameDay", "within5Pct"],
          properties: {
            ideas: { $ref: "#/definitions/count" },
            land: { $ref: "#/definitions/count" },
            medianDays: { type: "number", minimum: 0 },
            sameDay: { $ref: "#/definitions/count" },
            within5Pct: { type: "integer", minimum: 0, maximum: 100 },
          },
        },
        byOrigin: {
          type: "array",
          maxItems: 7,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["k", "total", "land", "drop", "open", "rate"],
            properties: {
              k: { $ref: "#/definitions/srcOrUnknown" },
              total: { $ref: "#/definitions/count" },
              land: { $ref: "#/definitions/count" },
              drop: { $ref: "#/definitions/count" },
              open: { $ref: "#/definitions/count" },
              rate: { type: "integer", minimum: 0, maximum: 100 },
            },
          },
        },
        byEffort: {
          type: "array",
          maxItems: 5,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["e", "total", "land", "drop", "open", "rate"],
            properties: {
              e: { type: "integer", minimum: 1, maximum: 5 },
              total: { $ref: "#/definitions/count" },
              land: { $ref: "#/definitions/count" },
              drop: { $ref: "#/definitions/count" },
              open: { $ref: "#/definitions/count" },
              rate: { type: "integer", minimum: 0, maximum: 100 },
            },
          },
        },
        months: {
          type: "array",
          maxItems: 120,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["m", "counts"],
            properties: {
              m: { $ref: "#/definitions/month" },
              counts: {
                type: "object",
                additionalProperties: false,
                properties: {
                  A: { $ref: "#/definitions/count" },
                  B: { $ref: "#/definitions/count" },
                  C: { $ref: "#/definitions/count" },
                  D: { $ref: "#/definitions/count" },
                  E: { $ref: "#/definitions/count" },
                  F: { $ref: "#/definitions/count" },
                  "?": { $ref: "#/definitions/count" },
                },
              },
            },
          },
        },
        ideas: {
          type: "array",
          maxItems: 600,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "t", "w", "o", "b", "born", "e"],
            properties: {
              id: { $ref: "#/definitions/ideaId" },
              t: { type: "string", maxLength: 80 },
              w: { type: "string", maxLength: 120 },
              o: { $ref: "#/definitions/srcOrUnknown" },
              b: { type: "string", enum: ["land", "drop", "open"] },
              // 選用（2026-12-24）：想法庫的原狀態、接著哪個想法
              s: { type: "string", maxLength: 16 },
              f: { type: "array", minItems: 1, maxItems: 3, items: { $ref: "#/definitions/ideaId" } },
              born: { $ref: "#/definitions/date" },
              e: { type: ["integer", "null"], minimum: 1, maximum: 5 },
            },
          },
        },
        returns: {
          type: "array",
          maxItems: 8,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "note", "chain"],
            properties: {
              name: { type: "string", minLength: 1, maxLength: 12 },
              note: { type: "string", maxLength: 80 },
              chain: { type: "array", minItems: 2, maxItems: 5, items: { $ref: "#/definitions/ideaId" } },
            },
          },
        },
        moves: {
          type: "array",
          maxItems: 8,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["k", "d", "q"],
            properties: {
              k: { type: "string", minLength: 1, maxLength: 16 },
              d: { type: "string", maxLength: 60 },
              q: {
                type: "array",
                minItems: 1,
                maxItems: 5,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["date", "text"],
                  properties: { date: { $ref: "#/definitions/date" }, text: { type: "string", minLength: 1, maxLength: 120 } },
                },
              },
            },
          },
        },
        repos: {
          type: "array",
          maxItems: 60,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "date", "d", "to"],
            properties: {
              name: { type: "string", minLength: 1, maxLength: 60 },
              date: { $ref: "#/definitions/date" },
              d: { type: "string", maxLength: 60 },
              to: { type: "string", enum: ["同行", "同事", "任何人", "自己"] },
            },
          },
        },
        claims: {
          type: "array",
          maxItems: 5,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "text", "ev", "link"],
            properties: {
              id: { type: "string", pattern: "^c[0-9a-f]{8}$" },
              text: { type: "string", minLength: 1, maxLength: 40 },
              ev: { type: "string", maxLength: 120 },
              link: { type: "string", enum: ["s1", "s2", "s3", "s4"] },
            },
          },
        },
      },
    },
  },
  // 你的判準（2026-11-30）：心得收成最多 9 條、每輪只因新心得或使用者的「說歪了」改字，取代燈塔／橋／張力／交織。
  // 「說歪了」另外走 GET／POST /api/insights/principles/notes（只新增，管線拉回去套用）。契約見 docs/insight-principles-api.md。
  "insight-principles": {
    version: 1,
    label: "判準",
    page: "心得",
    description: "你的判準：心得一輪輪精煉成最多 9 條（kb-pipeline 每天）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "insight-principles v1：你的判準",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "basis", "items", "changed", "pending", "dormant", "lastRun"],
      definitions: {
        insId: { type: "string", pattern: "^INS-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{8}$" },
        pid: { type: "string", pattern: "^P[0-9]{1,4}$" },
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        name: { type: "string", minLength: 1, maxLength: 10 },
        main: { type: "string", minLength: 1, maxLength: 60 },
        ev: { type: "array", maxItems: 60, items: { $ref: "#/definitions/insId" } },
        face: {
          type: "object",
          additionalProperties: false,
          required: ["text", "ev"],
          properties: { text: { type: "string", maxLength: 200 }, ev: { $ref: "#/definitions/ev" } },
        },
      },
      properties: {
        generatedAt: { $ref: "#/definitions/date" },
        basis: {
          type: "object",
          additionalProperties: false,
          required: ["insights", "used"],
          properties: { insights: { type: "integer", minimum: 0 }, used: { type: "integer", minimum: 0 } },
        },
        items: {
          type: "array",
          maxItems: 9,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "state", "text", "rounds", "bridge", "tension", "use"],
            properties: {
              id: { $ref: "#/definitions/pid" },
              name: { $ref: "#/definitions/name" },
              state: { type: "string", maxLength: 20 },
              text: { $ref: "#/definitions/main" },
              // 一輪：text 空字串＝這輪沒有改字（印證）；by 空字串＝起始時的試寫，非空＝實際跑出來的模型
              rounds: {
                type: "array",
                minItems: 1,
                maxItems: 60,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["date", "act", "text", "why", "ev", "by"],
                  properties: {
                    date: { $ref: "#/definitions/date" },
                    act: { type: "string", minLength: 1, maxLength: 10 },
                    text: { type: "string", maxLength: 60 },
                    why: { type: "string", maxLength: 300 },
                    ev: { $ref: "#/definitions/ev" },
                    by: { type: "string", maxLength: 10 },
                  },
                },
              },
              bridge: { $ref: "#/definitions/face" },
              tension: { $ref: "#/definitions/face" },
              use: { type: "string", maxLength: 200 },
            },
          },
        },
        changed: { type: "array", maxItems: 9, items: { $ref: "#/definitions/pid" } },
        pending: {
          type: "array",
          maxItems: 50,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["principleId", "text"],
            properties: { principleId: { $ref: "#/definitions/pid" }, text: { type: "string", minLength: 1, maxLength: 200 } },
          },
        },
        dormant: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "text"],
            properties: { id: { $ref: "#/definitions/pid" }, name: { $ref: "#/definitions/name" }, text: { $ref: "#/definitions/main" } },
          },
        },
        lastRun: {
          anyOf: [
            { type: "null" },
            {
              type: "object",
              additionalProperties: false,
              required: ["at", "notes"],
              properties: {
                at: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$" },
                notes: { type: "array", maxItems: 30, items: { type: "string", maxLength: 200 } },
              },
            },
          ],
        },
      },
    },
  },
  // 心得 AI 編織層（2026-11-20）：燈塔／橋／張力／知識庫交織。推送端 kb-pipeline 每週產生後推送；
  // 使用者的確認／否決另外走 GET／POST /api/insights/weave/verdicts（只新增，管線拉回去套用）。
  // 契約來源：PM 定稿的 insight-weave.v1.schema.json，逐字轉成物件。
  "insight-weave": {
    version: 1,
    label: "心得編織",
    page: "心得",
    description: "心得 AI 編織層：燈塔／橋／張力／知識庫交織（kb-pipeline 每週）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "insight-weave v1：心得 AI 編織層（燈塔／橋／張力／知識庫交織）",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "basis", "lighthouses", "insufficient", "bridges", "tensions", "kbLinks"],
      definitions: {
        insId: { type: "string", pattern: "^INS-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{8}$" },
        cluster: { type: "string", pattern: "^K[0-9]{2}$" },
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        text: { type: "string", minLength: 1, maxLength: 200 },
        note: { type: "string", maxLength: 120 },
        confidence: { type: "string", enum: ["high", "mid", "low"] },
        status: { type: "string", enum: ["proposed", "confirmed"] },
      },
      properties: {
        generatedAt: { $ref: "#/definitions/date" },
        basis: {
          type: "object",
          additionalProperties: false,
          required: ["insights", "lastInsightDate"],
          properties: {
            insights: { type: "integer", minimum: 0 },
            lastInsightDate: { anyOf: [{ $ref: "#/definitions/date" }, { type: "null" }] },
          },
        },
        lighthouses: {
          type: "array",
          maxItems: 60,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "cluster", "text", "evidence", "confidence", "status", "since"],
            properties: {
              id: { type: "string", pattern: "^L-[0-9a-f]{8}$" },
              cluster: { $ref: "#/definitions/cluster" },
              text: { $ref: "#/definitions/text" },
              evidence: { type: "array", minItems: 2, maxItems: 8, items: { $ref: "#/definitions/insId" } },
              confidence: { $ref: "#/definitions/confidence" },
              status: { $ref: "#/definitions/status" },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
        insufficient: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["cluster", "evidence", "note"],
            properties: {
              cluster: { $ref: "#/definitions/cluster" },
              evidence: { type: "array", minItems: 1, maxItems: 8, items: { $ref: "#/definitions/insId" } },
              note: { $ref: "#/definitions/note" },
            },
          },
        },
        bridges: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "title", "text", "ends", "confidence", "status", "note", "since"],
            properties: {
              id: { type: "string", pattern: "^B-[0-9a-f]{8}$" },
              title: { type: "string", minLength: 1, maxLength: 12 },
              text: { $ref: "#/definitions/text" },
              ends: {
                type: "array",
                minItems: 2,
                maxItems: 4,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["cluster", "evidence"],
                  properties: {
                    cluster: { $ref: "#/definitions/cluster" },
                    evidence: { type: "array", minItems: 1, maxItems: 4, items: { $ref: "#/definitions/insId" } },
                  },
                },
              },
              confidence: { $ref: "#/definitions/confidence" },
              status: { $ref: "#/definitions/status" },
              note: { $ref: "#/definitions/note" },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
        tensions: {
          type: "array",
          maxItems: 8,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "text", "members", "clusters", "confidence", "status", "since"],
            properties: {
              id: { type: "string", pattern: "^T-[0-9a-f]{8}$" },
              text: { $ref: "#/definitions/text" },
              members: { type: "array", minItems: 2, maxItems: 6, items: { $ref: "#/definitions/insId" } },
              clusters: { type: "array", minItems: 1, maxItems: 4, items: { $ref: "#/definitions/cluster" } },
              confidence: { $ref: "#/definitions/confidence" },
              status: { $ref: "#/definitions/status" },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
        kbLinks: {
          type: "array",
          maxItems: 16,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "kind", "topic", "insights", "text", "confidence", "status", "since"],
            properties: {
              id: { type: "string", pattern: "^K-[0-9a-f]{8}$" },
              kind: { type: "string", enum: ["apply", "seed", "blindspot"] },
              topic: { type: "string", minLength: 1, maxLength: 80 },
              insights: { type: "array", minItems: 0, maxItems: 10, items: { $ref: "#/definitions/insId" } },
              text: { $ref: "#/definitions/text" },
              confidence: { $ref: "#/definitions/confidence" },
              status: { $ref: "#/definitions/status" },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
        // 步驟對應（選填）：心得對到某一題的某一條 claim
        kbSteps: {
          type: "array",
          maxItems: 80,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "insight", "topic", "claim", "relation", "text", "confidence", "status", "since"],
            properties: {
              id: { type: "string", pattern: "^S-[0-9a-f]{8}$" },
              insight: { $ref: "#/definitions/insId" },
              topic: { type: "string", pattern: "^T[0-9]{8}-[0-9]{2,}$" },
              claim: { type: "string", pattern: "^c[0-9]{3,}$" },
              relation: { type: "string", enum: ["support", "extend", "contrast"] },
              text: { type: "string", minLength: 1, maxLength: 120 },
              confidence: { $ref: "#/definitions/confidence" },
              status: { $ref: "#/definitions/status" },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
        // 步驟橋（選填）：跨題目的同一步
        stepBridges: {
          type: "array",
          maxItems: 16,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "title", "text", "ends", "confidence", "status", "since"],
            properties: {
              id: { type: "string", pattern: "^J-[0-9a-f]{8}$" },
              title: { type: "string", minLength: 1, maxLength: 12 },
              text: { $ref: "#/definitions/text" },
              ends: {
                type: "array",
                minItems: 2,
                maxItems: 4,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["topic", "claim"],
                  properties: {
                    topic: { type: "string", pattern: "^T[0-9]{8}-[0-9]{2,}$" },
                    claim: { type: "string", pattern: "^c[0-9]{3,}$" },
                  },
                },
              },
              confidence: { $ref: "#/definitions/confidence" },
              status: { $ref: "#/definitions/status" },
              since: { $ref: "#/definitions/date" },
            },
          },
        },
      },
    },
  },
  // 範例：示範格式與測試用，沒有任何畫面使用它；之後第一個真的新 feed 進來時可以刪掉
  example: {
    version: 1,
    label: "範例資料",
    page: "系統",
    description: "範例 feed：一組標籤與數字（示範格式，沒有畫面使用）",
    maxBytes: 64 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "example feed v1",
      type: "object",
      additionalProperties: false,
      required: ["items"],
      properties: {
        items: {
          type: "array",
          maxItems: 100,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["label", "value"],
            properties: {
              label: { type: "string", minLength: 1, maxLength: 80 },
              value: { type: "number" },
              note: { type: ["string", "null"], maxLength: 200 },
            },
          },
        },
      },
    },
  },
  // 倉庫問題樹（#repos，4.8.0）：每個 GitHub 倉庫「要解決什麼問題」的分類、一句說明與倉庫之間的事實依賴。
  // 倉庫名稱屬個資（含私有倉庫），只存在資料庫；seed 由 Claude 產生、HERMES 推送，之後新倉庫在頁面上手動歸類（repo_tree_overrides）。
  // 跨欄位規則（repos 的 domain/sub 存在、deps 兩端不同）JSON Schema 表達不了，由前端合併時略過不合法的列。
  "repo-tree": {
    version: 1,
    label: "倉庫問題樹",
    page: "系統",
    description: "GitHub 倉庫依「要解決什麼問題」分類的樹：領域／子問題、每個倉庫的一句說明、倉庫之間的事實依賴",
    maxBytes: 256 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "repo-tree feed v1",
      type: "object",
      additionalProperties: false,
      required: ["domains", "repos", "deps"],
      properties: {
        domains: {
          type: "array",
          minItems: 1,
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "name", "problem", "color", "subs"],
            properties: {
              id: { type: "string", pattern: "^[a-z0-9-]{1,24}$" },
              name: { type: "string", minLength: 1, maxLength: 24 },
              problem: { type: "string", minLength: 0, maxLength: 60 },
              color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
              old: { type: "boolean" },
              subs: {
                type: "array",
                minItems: 1,
                maxItems: 12,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "name"],
                  properties: {
                    id: { type: "string", pattern: "^[a-z0-9-]{1,24}$" },
                    name: { type: "string", minLength: 1, maxLength: 24 },
                  },
                },
              },
            },
          },
        },
        repos: {
          type: "array",
          maxItems: 500,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "domain", "sub", "why"],
            properties: {
              name: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" },
              domain: { type: "string", pattern: "^[a-z0-9-]{1,24}$" },
              sub: { type: "string", pattern: "^[a-z0-9-]{1,24}$" },
              why: { type: "string", minLength: 0, maxLength: 80 },
              unsure: { type: "boolean" },
            },
          },
        },
        deps: {
          type: "array",
          maxItems: 200,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["from", "to", "type", "label", "sure"],
            properties: {
              from: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" },
              to: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" },
              type: { enum: ["data", "deploy", "api", "db", "history"] },
              label: { type: "string", minLength: 1, maxLength: 60 },
              sure: { type: "boolean" },
            },
          },
        },
        autoCommit: {
          type: "array",
          maxItems: 50,
          items: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" },
        },
      },
    },
  },
  // 目標的 AI 提案與近況（2026-12-14，MERIDIAN 改版）：kb-pipeline 每晚推。提案只在使用者按 ✓ 後才套用
  // （POST /api/goals/verdicts，在同一個交易裡寫判決與套用）。契約見 docs/goals-api.md。
  "goal-ai": {
    version: 1,
    label: "目標提案",
    page: "生活",
    description: "目標：AI 提案（根據／改寫）與近 14 天往目標走或偏離的證據（kb-pipeline 每晚）",
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "goal-ai v1：目標的 AI 提案與近況",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "goals"],
      definitions: {
        pid: { type: "string", pattern: "^[a-z0-9]{6,16}$" },
        date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        why: { type: "string", maxLength: 120 },
        rootRef: {
          anyOf: [
            { type: "object", properties: { kind: { const: "view" }, ref: { type: "string", pattern: "^V[0-9]{1,3}$" } } },
            { type: "object", properties: { kind: { const: "principle" }, ref: { type: "string", pattern: "^P[0-9]{1,4}$" } } },
            { type: "object", properties: { kind: { const: "insight" }, ref: { type: "string", pattern: "^INS-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{8}$" } } },
            { type: "object", properties: { kind: { const: "idea" }, ref: { type: "string", pattern: "^IDEA-[0-9]{4,}$" } } },
          ],
        },
      },
      properties: {
        generatedAt: { type: "string", minLength: 10, maxLength: 40 },
        goals: {
          type: "array",
          maxItems: 10,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["code", "proposals", "evidence"],
            properties: {
              code: { type: "string", pattern: "^G-[0-9]{2,3}$" },
              proposals: {
                type: "array",
                maxItems: 8,
                items: {
                  oneOf: [
                    {
                      type: "object",
                      additionalProperties: false,
                      required: ["id", "type", "kind", "ref", "why"],
                      properties: {
                        id: { $ref: "#/definitions/pid" },
                        type: { const: "root" },
                        kind: { enum: ["view", "principle", "insight", "idea"] },
                        ref: { type: "string", maxLength: 40 },
                        why: { $ref: "#/definitions/why" },
                      },
                      allOf: [{ $ref: "#/definitions/rootRef" }],
                    },
                    {
                      type: "object",
                      additionalProperties: false,
                      required: ["id", "type", "text", "why"],
                      properties: {
                        id: { $ref: "#/definitions/pid" },
                        type: { const: "retitle" },
                        text: { type: "string", minLength: 1, maxLength: 80 },
                        why: { $ref: "#/definitions/why" },
                      },
                    },
                  ],
                },
              },
              evidence: {
                type: "array",
                maxItems: 20,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["date", "stance", "dim", "text", "source"],
                  properties: {
                    date: { $ref: "#/definitions/date" },
                    stance: { enum: ["aligned", "drift"] },
                    dim: { enum: ["lifeFreedom", "fitness", "calm", "mind", "social", "travel", null] },
                    text: { type: "string", minLength: 1, maxLength: 80 },
                    source: { enum: ["diary", "idea", "trip", "insight"] },
                    ref: { type: "string", minLength: 1, maxLength: 60 },
                  },
                },
              },
              conclusion: {
                type: "object",
                additionalProperties: false,
                required: ["text", "date"],
                properties: { text: { type: "string", minLength: 1, maxLength: 160 }, date: { $ref: "#/definitions/date" } },
              },
            },
          },
        },
      },
    },
  },
  // 事情影響到哪個面向（6.1.0）：kb-pipeline 每晚替事件與心得標六面向，只送有標到的。前端用在事情頁的「影響到」與山上的光點。
  "thing-dims": {
    version: 1,
    label: "影響到哪一面",
    page: "一片海",
    description: "事件與心得各影響到哪個面向（kb-pipeline 每晚）",
    maxBytes: 2 * 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "thing-dims v1：事件與心得影響到的面向",
      type: "object",
      additionalProperties: false,
      required: ["generatedAt", "things"],
      properties: {
        generatedAt: { type: "string", minLength: 10, maxLength: 40 },
        things: {
          type: "array",
          maxItems: 6000,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["kind", "id", "dims"],
            properties: {
              kind: { enum: ["event", "insight"] },
              id: { type: "string", minLength: 1, maxLength: 200 },
              dims: { type: "array", minItems: 1, maxItems: 2, uniqueItems: true, items: { enum: ["lifeFreedom", "fitness", "calm", "mind", "social", "travel"] } },
              why: { type: "string", minLength: 1, maxLength: 40 },
            },
          },
        },
      },
    },
  },
  // 一片海：業務群島、案件航程、做法（星）、踩過的坑（暗礁）、會準時回來的日子（候鳥）；推送端 kb-pipeline scripts/kbcore/sea_world.py（每晚一次）。
  "sea-world": {
    version: 1,
    label: "海圖",
    page: "一片海",
    description: "一片海：業務群島與航線、案件航程、做法、踩過的坑、會準時回來的日子、日子與人（kb-pipeline 每晚）",
    maxBytes: 2 * 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "sea-world v1：一片海",
      ...seaObj(["generatedAt", "today", "harbours", "links", "voyages", "visits", "stars", "reefs", "birds", "days", "weeks", "months", "people", "goals"], {
        generatedAt: seaText(40, 10),
        today: SEA_DATE,
        harbours: { ...seaList(seaObj(["id", "name", "area", "x", "y", "topics", "cases", "last", "route", "shelf"], {
          id: SEA_ID, name: seaText(40, 1), area: { enum: ["work", "life"] }, x: { type: "number", minimum: 0, maximum: 100 }, y: { type: "number", minimum: 0, maximum: 100 },
          topics: seaList(seaObj(["id", "name", "why", "updated", "docs"], { id: seaText(40, 1), name: seaText(200, 1), why: seaText(600), updated: seaText(20), docs: { type: "integer", minimum: 0 } }), 60),
          cases: seaList(seaText(200, 1), 400), last: seaText(20),
          route: seaObj(["stops", "edges"], { stops: { ...seaList(SEA_ROUTE_STOP, 30), minItems: 1 }, edges: seaList({ type: "array", minItems: 2, maxItems: 3, items: seaText(60) }, 60) }),
          shelf: seaList(SEA_FILE, 200),
        }), 40), minItems: 1 },
        links: seaList({ type: "array", minItems: 2, maxItems: 3, items: seaText(80) }, 80),
        voyages: seaList(seaObj(["name", "harbour", "also", "legs", "events", "ref", "undated", "from", "to", "at"], {
          name: seaText(200, 1), harbour: SEA_ID, also: seaList(SEA_ID, 10),
          legs: seaList(seaObj(["stop", "items"], { stop: { anyOf: [{ type: "null" }, SEA_STOP] }, items: { ...seaList(seaObj(["d", "t"], { d: SEA_DATE, t: seaText(400) }), 400), minItems: 1 } }), 400),
          events: { type: "integer", minimum: 0 }, ref: { type: "integer", minimum: 0 }, undated: { type: "integer", minimum: 0 },
          from: SEA_DATE_OR_NULL, to: SEA_DATE_OR_NULL, at: { anyOf: [{ type: "null" }, SEA_STOP] },
        }), 600),
        visits: { type: "object", maxProperties: 1200, additionalProperties: { type: "integer", minimum: 1 } },
        stars: seaList(seaObj(["id", "t", "n", "u", "w", "one", "judge", "h"], {
          id: seaText(40, 1), t: seaText(200, 1), n: { type: "integer", minimum: 0 }, u: seaText(20), w: seaText(600), one: seaText(1000), judge: seaList(seaText(1000), 5), h: { anyOf: [{ type: "null" }, SEA_ID] },
        }), 400),
        reefs: seaList(seaObj(["id", "t", "h", "pits"], { id: seaText(40, 1), t: seaText(200, 1), h: SEA_ID, pits: { ...seaList(seaText(1000, 1), 20), minItems: 1 } }), 400),
        birds: seaList(seaObj(["id", "t", "src"], { id: SEA_DATE, t: seaText(40, 1), src: SEA_DATE }), 8),
        days: seaList(seaObj(["id", "t", "full", "ph"], { id: SEA_DATE, t: seaText(600), full: seaText(4000), ph: seaList(seaText(20, 1), 7),
          // 日報「時刻」（2026-12-29 起）：時段、份量 1–5、小標；舊日報沒有這欄
          mo: seaList(seaObj(["s", "w", "t"], { s: seaText(4, 1), w: { type: "integer", minimum: 1, maximum: 5 }, t: seaText(40, 1) }), 6) }), 120),
        weeks: seaList(SEA_PERIOD, 20),
        months: seaList(SEA_PERIOD, 20),
        people: seaList(seaObj(["id", "t", "n", "last", "ev"], { id: seaText(80, 1), t: seaText(80, 1), n: { type: "integer", minimum: 1 }, last: SEA_DATE, ev: seaList(seaObj(["d", "t"], { d: SEA_DATE, t: seaText(80) }), 10) }), 80),
        goals: seaList(seaObj(["d", "g", "t"], { d: SEA_DATE, g: seaText(20), t: seaText(400) }), 20),
      }),
    },
  },
  // 業務步驟島上的「判斷」：一條判斷從哪件案子來、用在哪、接下來哪裡會用到；推送端 kb-pipeline scripts/kbcore/case_judgments.py（每晚一次）。
  "case-judgments": {
    version: 1,
    label: "案件裡的判斷",
    page: "一片海",
    description: "案件裡反覆用到的判斷：每一次都有事件原文，附接下來會用到的地方（kb-pipeline 每晚）",
    maxBytes: 2 * 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "case-judgments v1：案件裡的判斷",
      ...seaObj(["generatedAt", "uses"], {
        generatedAt: seaText(40, 10),
        uses: seaList(seaObj(["id", "t", "s", "rule", "star", "steps", "next"], {
          id: { type: "string", pattern: "^[a-z][a-z0-9]{0,15}-\\d{1,5}$" }, t: seaText(40, 1), s: seaText(30), rule: seaText(120, 1), star: seaText(200),
          steps: { ...seaList(JUDGE_STEP, 40), minItems: 1 }, next: seaList(JUDGE_NEXT, 2),
        }), 300),
      }),
    },
  },
  // 做法的每一句走到業務哪一步會用到；推送端 kb-pipeline scripts/kbcore/sea_ties.py（每晚一次）。句子只給編號，字以 topics 的 claims 為準。
  "way-steps": {
    version: 1,
    label: "做法對到業務步驟",
    page: "一片海",
    description: "主題知識頁的每一句落在業務的哪個步驟；沒對到的句子不列（kb-pipeline 每晚）",
    maxBytes: 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "way-steps v1：做法對到業務步驟",
      ...seaObj(["generatedAt", "ways"], {
        generatedAt: seaText(40, 10),
        ways: seaList(seaObj(["id", "h", "on"], {
          id: seaText(40, 1), h: SEA_ID,
          on: { type: "object", maxProperties: 400, propertyNames: { pattern: "^c\\d{1,6}$" }, additionalProperties: SEA_ID },
        }), 400),
      }),
    },
  },
  // 還沒做的想法：被什麼事引起、會用在業務哪一步、跟哪句心得有關；推送端同上。
  "idea-ties": {
    version: 1,
    label: "想法的來處與關聯",
    page: "一片海",
    description: "還沒做的想法是怎麼來的（附日記原文）、做成後哪個業務步驟會不一樣、跟哪句心得有關（kb-pipeline 每晚）",
    maxBytes: 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "idea-ties v1：想法的來處與關聯",
      ...seaObj(["generatedAt", "ideas"], {
        generatedAt: seaText(40, 10),
        ideas: seaList(seaObj(["id", "at", "from", "quote", "said", "to", "ins"], {
          id: { type: "string", pattern: "^IDEA-\\d{4,}$", maxLength: 40 }, at: { type: "string", pattern: "^(\\d{2}:\\d{2})?$" },
          from: seaText(80), quote: seaText(160), said: seaText(240),
          to: seaList(seaObj(["stop", "why"], { stop: SEA_STOP, why: seaText(60, 1) }), 2),
          ins: seaList(seaObj(["id", "why", "t", "d"], { id: seaText(80, 1), why: seaText(60, 1), t: seaText(320, 1), d: SEA_DATE }), 2),
        }), 600),
      }),
    },
  },
  "insight-ties": {
    version: 1,
    label: "心得之間的關聯",
    page: "一片海",
    description: "每一則心得接著以前哪幾則：哪一種關係、怎麼變的（kb-pipeline 每晚）",
    maxBytes: 2 * 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "insight-ties v1：心得之間的關聯",
      ...seaObj(["generatedAt", "ties"], {
        generatedAt: seaText(40, 10),
        ties: seaList(seaObj(["id", "to"], {
          id: seaText(80, 1),
          to: { ...seaList(seaObj(["id", "k", "how", "why"], {
            id: seaText(80, 1), k: { type: "string", enum: ["更進一步", "又一次", "改變了", "兩邊拉扯"] }, how: seaText(16), why: seaText(60, 1),
          }), 2), minItems: 1 },
        }), 4000),
      }),
    },
  },
  "big-spend": {
    version: 1,
    label: "大宗花費與夢想清單",
    page: "一片海",
    description: "日記裡買過的大件東西（定價、自己出多少、買了以後哪幾天又寫到它）、想買還沒買的、使用者要求重算上限的時間（kb-pipeline，每晚讀日記）",
    maxBytes: 1024 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "big-spend v1：大宗花費與夢想清單",
      ...seaObj(["generatedAt", "now", "items", "wish", "redo"], {
        generatedAt: seaText(40, 10),
        now: SEA_DATE,
        items: seaList(seaObj(["id", "d", "t", "price", "own", "share", "parts", "keep", "use", "q", "joy"], {
          id: { type: "string", pattern: "^b\\d{8}-c?\\d{1,3}$" }, d: SEA_DATE, t: seaText(40, 1),
          price: SPEND_MONEY, own: SPEND_MONEY, share: { type: ["string", "null"], maxLength: 40 }, parts: { type: ["integer", "null"], minimum: 2, maximum: 60 },
          keep: { type: "boolean" }, use: SEA_DATE_OR_NULL, q: seaText(160, 1), joy: seaList(seaObj(["d", "q"], { d: SEA_DATE, q: seaText(160, 1) }), 60),
        }), 400),
        wish: seaList(seaObj(["id", "t", "price", "said"], {
          id: { type: "string", pattern: "^w\\d{8}-c?\\d{1,3}$" }, t: seaText(40, 1), price: SPEND_MONEY,
          said: { ...seaList(seaObj(["d", "q"], { d: SEA_DATE, q: seaText(160, 1) }), 40), minItems: 1 },
        }), 60),
        redo: seaList({ type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$" }, 40),
      }),
    },
  },
  "gemini-usage": {
    version: 1,
    label: "付費模型額度",
    page: "系統",
    description: "知識庫自己記的 Gemini 付費用量：這個月用掉多少、上限多少、上一次用成了沒（kb-pipeline 有變才推）",
    maxBytes: 4 * 1024,
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "gemini-usage v1：Gemini 付費額度",
      ...seaObj(["month", "usedUsd", "capUsd", "calls", "model", "last"], {
        month: { type: "string", pattern: "^\\d{4}-\\d{2}$" },
        usedUsd: { type: "number", minimum: 0 }, capUsd: { type: "number", exclusiveMinimum: 0 }, calls: { type: "integer", minimum: 0 },
        model: seaText(60, 1),
        last: { anyOf: [{ type: "null" }, seaObj(["at", "error"], { at: seaText(40), error: seaText(80) })] },
      }),
    },
  },
};
