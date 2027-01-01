import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FEED_NAME, FEED_PAGES, FEED_REGISTRY } from "./registry";
import { validateFeedRequest } from "../lib/feedValidate";

// 推送端用的 JSON 檔：<repo>/schemas/feeds/<name>.v<version>.schema.json，必須與登記表一致。
// 改了登記表：UPDATE_SCHEMAS=1 pnpm --filter @workspace/api-server test 重新輸出。
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../schemas/feeds");

describe("feed registry", () => {
  it("名稱合法、版本是正整數、schema 是物件、每種都有純中文 label 與合法 page", () => {
    for (const [name, def] of Object.entries(FEED_REGISTRY)) {
      expect(FEED_NAME.test(name), name).toBe(true);
      expect(Number.isInteger(def.version) && def.version >= 1, name).toBe(true);
      expect(typeof def.schema).toBe("object");
      expect(def.description.length).toBeGreaterThan(0);
      expect(def.label.trim().length, `${name} 缺 label`).toBeGreaterThan(0);
      expect(/[A-Za-z]/.test(def.label.replace(/AI/g, "")), `${name} 的 label 不得含英文代號：${def.label}`).toBe(false);
      expect(FEED_PAGES.includes(def.page), `${name} 的 page 不合法：${def.page}`).toBe(true);
    }
  });

  it("schemas/feeds/ 的 JSON 檔與登記表一致（不漂移）", () => {
    if (process.env["UPDATE_SCHEMAS"] === "1") mkdirSync(dir, { recursive: true });
    for (const [name, def] of Object.entries(FEED_REGISTRY)) {
      const file = path.join(dir, `${name}.v${def.version}.schema.json`);
      const want = JSON.stringify(def.schema, null, 2) + "\n";
      if (process.env["UPDATE_SCHEMAS"] === "1") writeFileSync(file, want);
      expect(existsSync(file), `缺 ${file}（跑 UPDATE_SCHEMAS=1 重新輸出）`).toBe(true);
      expect(readFileSync(file, "utf8"), file).toBe(want);
    }
  });

  it("kb-arch-stats：推送端實際產出的形狀通過、缺欄位或多餘欄位被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-10-22", payload });
    const ok = { computedAt: "2026-10-22T10:00:00+08:00", nodes: {
      L1: { metrics: [{ label: "候選事件（累計）", value: 5, hint: "x" }, { label: "待處理", value: "1 / 2", tone: "warn" }] },
      L4: { error: "RuntimeError: 找不到收件夾" },
    } };
    expect(validateFeedRequest("kb-arch-stats", body(ok)).ok).toBe(true);
    expect(validateFeedRequest("kb-arch-stats", body({ nodes: {} })).ok).toBe(false);
    expect(validateFeedRequest("kb-arch-stats", body({ ...ok, extra: 1 })).ok).toBe(false);
    expect(validateFeedRequest("kb-arch-stats", body({ computedAt: ok.computedAt, nodes: { L1: { metrics: [{ label: "x" }] } } })).ok).toBe(false);
  });

  it("gemini-usage：推送端的形狀通過；負數、沒有上限、多餘欄位被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-12-30", payload });
    const ok = { month: "2026-12", usedUsd: 0.0123, capUsd: 8, calls: 1, model: "gemini-4-neon", last: { at: "2026-12-30T15:00:00+00:00", error: "" } };
    for (const p of [ok, { ...ok, last: null }]) expect(validateFeedRequest("gemini-usage", body(p)).ok).toBe(true);
    for (const p of [{ ...ok, usedUsd: -1 }, { ...ok, capUsd: 0 }, { ...ok, month: "12" }, { ...ok, key: "x" }]) expect(validateFeedRequest("gemini-usage", body(p)).ok).toBe(false);
  });

  it("way-steps、idea-ties：推送端的形狀通過；多餘欄位、壞編號、太多條被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-12-30", payload }), g = "2026-12-30T23:00:00+08:00";
    const way = { id: "T20261223-01", h: "re", on: { c001: "n1", c12: "out" } }, tie = { id: "IDEA-0001", at: "09:10", from: "整理時想到", quote: "又改了三次", said: "", to: [{ stop: "re/n1", why: "不用再改" }], ins: [{ id: "INS-2026-12-01-0123abcd", why: "同一件事", t: "麻煩的事做一次", d: "2026-12-01" }] };
    for (const w of [way, { ...way, on: {} }]) expect(validateFeedRequest("way-steps", body({ generatedAt: g, ways: [w] })).ok).toBe(true);
    for (const w of [{ ...way, h: "" }, { ...way, on: { k1: "n1" } }, { ...way, on: { c1: "" } }, { ...way, t: "字" }]) expect(validateFeedRequest("way-steps", body({ generatedAt: g, ways: [w] })).ok, JSON.stringify(w)).toBe(false);
    for (const i of [tie, { ...tie, at: "", to: [], ins: [] }]) expect(validateFeedRequest("idea-ties", body({ generatedAt: g, ideas: [i] })).ok).toBe(true);
    for (const i of [{ ...tie, id: "X-1" }, { ...tie, at: "9點" }, { ...tie, to: [{ stop: "re", why: "x" }] }, { ...tie, to: Array(3).fill(tie.to[0]) }, { ...tie, ins: [{ ...tie.ins[0], d: "" }] }]) expect(validateFeedRequest("idea-ties", body({ generatedAt: g, ideas: [i] })).ok, JSON.stringify(i)).toBe(false);
  });

  it("insight-ties：推送端的形狀通過；不認得的關係、空的、太多條、太長被擋", () => {
    const body = (ties: unknown) => ({ schemaVersion: 1, generatedAt: "2027-01-01", payload: { generatedAt: "2027-01-01T23:00:00+08:00", ties } });
    const to = { id: "INS-2026-11-14-0123abcd", k: "改變了", how: "從照清單，到看當天", why: "以前先列清單；這次看當天。" }, tie = { id: "INS-2026-12-30-0123abcd", to: [to] };
    for (const t of [[], [tie], [{ ...tie, to: [to, { ...to, how: "" }] }]]) expect(validateFeedRequest("insight-ties", body(t)).ok).toBe(true);
    for (const t of [{ ...tie, to: [] }, { ...tie, to: [to, to, to] }, { ...tie, to: [{ ...to, k: "很像" }] }, { ...tie, to: [{ ...to, why: "" }] }, { ...tie, to: [{ ...to, how: "長".repeat(17) }] }, { ...tie, x: 1 }]) {
      expect(validateFeedRequest("insight-ties", body([t])).ok).toBe(false);
    }
  });

  it("big-spend：推送端的形狀通過；總資產、壞編號、負數、沒說過的夢想被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-12-31", payload });
    const item = { id: "b20260301-1", d: "2026-03-01", t: "測試洗衣機", price: 30000, own: 18000, share: "家人分擔 12,000", parts: 12, keep: false, use: null, q: "洗衣機下訂了", joy: [{ d: "2026-03-09", q: "這台真的安靜" }] };
    const wish = { id: "w20260401-c1", t: "測試相機", price: null, said: [{ d: "2026-04-01", q: "好想買" }] };
    const ok = { generatedAt: "2026-12-31T23:00:00+08:00", now: "2026-12-31", items: [item], wish: [wish], redo: ["2026-08-01 14:05"] };
    for (const p of [ok, { ...ok, items: [], wish: [], redo: [] }, { ...ok, items: [{ ...item, price: null, own: null, share: null, parts: null }] }]) expect(validateFeedRequest("big-spend", body(p)).ok).toBe(true);
    for (const p of [{ ...ok, assets: 1 }, { ...ok, items: [{ ...item, id: "x" }] }, { ...ok, items: [{ ...item, price: -1 }] }, { ...ok, wish: [{ ...wish, said: [] }] }, { ...ok, redo: ["8/1"] }]) expect(validateFeedRequest("big-spend", body(p)).ok, JSON.stringify(p)).toBe(false);
  });

  it("thing-dims：推送端的形狀通過；空面向、重複、未知種類、理由過長被擋", () => {
    const body = (things: unknown) => ({ schemaVersion: 1, generatedAt: "2026-12-23", payload: { generatedAt: "2026-12-23T23:00:00+08:00", things } });
    const t = { kind: "event", id: "L1-2026-12-22-001", dims: ["calm"], why: "趕了三天" };
    for (const ok of [[], [t], [{ kind: "insight", id: "INS-2026-12-01-0123abcd", dims: ["mind", "calm"] }]]) expect(validateFeedRequest("thing-dims", body(ok)).ok).toBe(true);
    for (const bad of [{ ...t, dims: [] }, { ...t, dims: ["calm", "calm"] }, { ...t, dims: ["money"] }, { ...t, dims: ["calm", "mind", "social"] }, { ...t, kind: "person" }, { ...t, why: "字".repeat(41) }, { ...t, why: "" }, { ...t, x: 1 }]) {
      expect(validateFeedRequest("thing-dims", body([bad])).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it("vikunja-gantt：推送端實際產出的形狀通過、日期格式或多餘欄位被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-10-24", payload });
    const task = { id: 8, title: "T8", projectId: 2, start: null, end: null, due: "2026-11-02", done: false, doneAt: null, priority: 5, percentDone: 46 };
    const ok = { computedAt: "2026-10-24T10:00:00+08:00", baseUrl: "https://v.example", doneDays: 30,
      projects: [{ id: 2, title: "生活", color: null }, { id: 1, title: "工作", color: "#e2584f" }], tasks: [task], undatedOpen: 1, truncated: 0 };
    expect(validateFeedRequest("vikunja-gantt", body(ok)).ok).toBe(true);
    expect(validateFeedRequest("vikunja-gantt", body({ ...ok, tasks: [{ ...task, due: "2026-11-02T10:00:00Z" }] })).ok).toBe(false);
    expect(validateFeedRequest("vikunja-gantt", body({ ...ok, tasks: [{ ...task, extra: 1 }] })).ok).toBe(false);
    expect(validateFeedRequest("vikunja-gantt", body({ ...ok, baseUrl: "javascript:alert(1)" })).ok).toBe(false);
  });

  it("tasks-done：推送端實際產出的形狀通過、0 筆或壞日期被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-10-25", payload });
    const ok = { computedAt: "2026-10-25T10:00:00+08:00", since: "2026-10-24", days: [{ date: "2026-10-24", count: 1 }, { date: "2026-10-25", count: 2 }] };
    expect(validateFeedRequest("tasks-done", body(ok)).ok).toBe(true);
    expect(validateFeedRequest("tasks-done", body({ ...ok, since: null, days: [] })).ok).toBe(true);
    expect(validateFeedRequest("tasks-done", body({ ...ok, days: [{ date: "2026-10-24", count: 0 }] })).ok).toBe(false);
    expect(validateFeedRequest("tasks-done", body({ ...ok, days: [{ date: "10/24", count: 1 }] })).ok).toBe(false);
    // titles 選填（2026-10-30 起）：帶了也通過、超過每天 30 筆被擋
    expect(validateFeedRequest("tasks-done", body({ ...ok, days: [{ date: "2026-10-24", count: 2, titles: ["甲", "乙"] }] })).ok).toBe(true);
    expect(validateFeedRequest("tasks-done", body({ ...ok, days: [{ date: "2026-10-24", count: 31, titles: Array(31).fill("x") }] })).ok).toBe(false);
  });

  it("companion：relationDays／relationSince 選填；公事性質、壞日期、壞列舉被擋", () => {
    const base = { computedAt: "2026-11-29T10:00:00+08:00", date: "2026-11-29", onThisDay: [], quietPeople: [], socialDays: [] };
    const body = (over: object) => ({ schemaVersion: 1, generatedAt: "2026-11-29", payload: { ...base, ...over } });
    const r = { date: "2026-11-28", name: "甲", type: "face_to_face", nature: "social", quality: "together", category: "colleague" };
    expect(validateFeedRequest("companion", body({})).ok).toBe(true);
    expect(validateFeedRequest("companion", body({ relationSince: "2026-08-15", relationDays: [r] })).ok).toBe(true);
    expect(validateFeedRequest("companion", body({ relationSince: null, relationDays: [] })).ok).toBe(true);
    expect(validateFeedRequest("companion", body({ relationDays: [{ ...r, quality: "intimate" }] })).ok).toBe(true);
    expect(validateFeedRequest("companion", body({ relationDays: [{ ...r, what: "一起吃晚餐", with: ["乙"] }] })).ok).toBe(true);
    for (const bad of [{ nature: "work" }, { date: "dddd-dd-dd" }, { quality: "x" }, { type: "x" }, { name: "" }, { what: "長".repeat(61) }, { with: "乙" }])
      expect(validateFeedRequest("companion", body({ relationDays: [{ ...r, ...bad }] })).ok).toBe(false);
  });

  it("works：合法作品能過，日期格式錯、星數超出、類型不認得被擋", () => {
    const body = (works: unknown[]) => ({ schemaVersion: 1, generatedAt: "2026-11-28", payload: { computedAt: "2026-11-28T22:00:00+08:00", works } });
    const ok = { date: "2026-11-27", title: "Hades II", kind: "game", stars: 5, quote: "好玩到停不下來" };
    expect(validateFeedRequest("works", body([ok])).ok).toBe(true);
    const withWish = (w: unknown) => { const b = body([ok]); return validateFeedRequest("works", { ...b, payload: { ...b.payload, wishes: [w] } }).ok; };
    expect(withWish({ date: "2026-11-27", title: "新作", kind: "game", releaseDate: "2027-01-01" })).toBe(true);
    expect(withWish({ date: "2026-11-27", title: "新作", kind: "game", closed: true })).toBe(true);
    expect(withWish({ date: "2026-11-27", title: "新作", kind: "game", releaseDate: "明年" })).toBe(false);
    expect(validateFeedRequest("works", body([{ ...ok, date: "dddd-dd-dd" }])).ok).toBe(false);
    expect(validateFeedRequest("works", body([{ ...ok, date: "2026/11/27" }])).ok).toBe(false);
    expect(validateFeedRequest("works", body([{ ...ok, stars: 6 }])).ok).toBe(false);
    expect(validateFeedRequest("works", body([{ ...ok, kind: "anime" }])).ok).toBe(false);
  });

  it("companion：新欄位（usualGapDays／overdue／names／types）選填，舊推送仍合法，超量被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-11-07", payload });
    const old = { computedAt: "2026-11-07T10:00:00+08:00", date: "2026-11-07", onThisDay: [],
      quietPeople: [{ name: "王小明", lastDate: "2026-06-01", daysQuiet: 159, events: 5 }], socialDays: [{ date: "2026-11-06", people: 2 }] };
    expect(validateFeedRequest("companion", body(old)).ok).toBe(true);
    const next = { ...old,
      quietPeople: [{ ...old.quietPeople[0], usualGapDays: 30, overdue: 5.3 }, { name: "李小華", lastDate: "2026-05-01", daysQuiet: 190, events: 2, usualGapDays: null }],
      socialDays: [{ date: "2026-11-06", people: 2, names: ["甲", "乙"], types: { face_to_face: 1, call: 0, text: 1 } }] };
    expect(validateFeedRequest("companion", body(next)).ok).toBe(true);
    const day = (extra: object) => body({ ...old, socialDays: [{ date: "2026-11-06", people: 2, ...extra }] });
    expect(validateFeedRequest("companion", day({ names: Array.from({ length: 21 }, (_, i) => `n${i}`) })).ok).toBe(false);
    expect(validateFeedRequest("companion", day({ types: { face_to_face: 1, call: 0 } })).ok).toBe(false);
    expect(validateFeedRequest("companion", day({ types: { face_to_face: 1, call: 0, text: 1, other: 1 } })).ok).toBe(false);
    expect(validateFeedRequest("companion", body({ ...old, quietPeople: [{ ...old.quietPeople[0], usualGapDays: 0 }] })).ok).toBe(false);
    // 只有社交紀錄、沒有事件連到人物頁的人 events＝0 要能過（kb-pipeline companion v2）；負數仍擋
    expect(validateFeedRequest("companion", body({ ...old, quietPeople: [{ ...old.quietPeople[0], events: 0, lastEvent: null }] })).ok).toBe(true);
    expect(validateFeedRequest("companion", body({ ...old, quietPeople: [{ ...old.quietPeople[0], events: -1 }] })).ok).toBe(false);
  });

  it("insight-weave：kbSteps／stepBridges 選填，舊 payload 照過、合法樣本通過、壞值被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-11-22", payload });
    const base = {
      generatedAt: "2026-11-22",
      basis: { insights: 1, lastInsightDate: "2026-11-21" },
      lighthouses: [], insufficient: [], bridges: [], tensions: [], kbLinks: [],
    };
    const kbStep = {
      id: "S-1a2b3c4d", insight: "INS-2026-10-01-0a1b2c3d", topic: "T20261105-01", claim: "c005",
      relation: "support", text: "這則心得印證了這一步", confidence: "mid", status: "proposed", since: "2026-11-22",
    };
    const stepBridge = {
      id: "J-1a2b3c4d", title: "同一步", text: "兩題在做同一件事",
      ends: [{ topic: "T20261105-01", claim: "c005" }, { topic: "T20261107-02", claim: "c012" }],
      confidence: "mid", status: "proposed", since: "2026-11-22",
    };
    // 沒有新欄位的舊 payload 通過
    expect(validateFeedRequest("insight-weave", body(base)).ok).toBe(true);
    // 合法新欄位通過
    expect(validateFeedRequest("insight-weave", body({ ...base, kbSteps: [kbStep], stepBridges: [stepBridge] })).ok).toBe(true);
    // relation 不合法
    expect(validateFeedRequest("insight-weave", body({ ...base, kbSteps: [{ ...kbStep, relation: "agree" }] })).ok).toBe(false);
    // stepBridges 只有 1 端
    expect(validateFeedRequest("insight-weave", body({ ...base, stepBridges: [{ ...stepBridge, ends: [stepBridge.ends[0]] }] })).ok).toBe(false);
    // id 前綴錯
    expect(validateFeedRequest("insight-weave", body({ ...base, kbSteps: [{ ...kbStep, id: "X-1a2b3c4d" }] })).ok).toBe(false);
    expect(validateFeedRequest("insight-weave", body({ ...base, stepBridges: [{ ...stepBridge, id: "S-1a2b3c4d" }] })).ok).toBe(false);
  });

  it("idea-map：合法樣本通過；id／種類／來源不對、多餘欄位被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-11-29", payload });
    const link = { id: "R-1a2b3c4d", a: "IDEA-0001", b: "IDEA-0002", kind: "grow", text: "往前一步", src: "ai", status: "proposed", since: "2026-11-29" };
    const ok = {
      generatedAt: "2026-11-29", threads: [{ id: "kb", name: "知識庫與心得" }, { id: "t1a2b3c", name: "旅行" }],
      places: [{ idea: "IDEA-0001", thread: "kb" }], links: [link],
    };
    const pass = (p: unknown) => validateFeedRequest("idea-map", body(p)).ok;
    expect(pass(ok)).toBe(true);
    expect(pass({ ...ok, threads: [], places: [], links: [] })).toBe(true);
    for (const bad of [{ id: "L-1a2b3c4d" }, { a: "IDEA-1" }, { kind: "love" }, { src: "me" }, { text: "" }, { status: "no" }, { extra: 1 }]) {
      expect(pass({ ...ok, links: [{ ...link, ...bad }] })).toBe(false);
    }
    expect(pass({ ...ok, places: [{ idea: "IDEA-0001", thread: "Bad Id" }] })).toBe(false);
  });

  it("idea-collisions：合法樣本通過；id、長度、多餘欄位被擋", () => {
    const card = {
      id: "X-1a2b3c4d", title: "虛構卡片", why: "原因", idea: "做法", step: "一步", risk: "問題", since: "2026-11-29", accepted: false, source: "IDEA-0001",
      insight: { id: "INS-2026-11-01-0a1b2c3d", date: "2026-11-01", quote: "虛構心得", verbatim: true },
      kb: { name: "虛構題目", quote: "虛構條目", gap: true, topic: "T20261105-22", claim: "c025" },
    };
    const pass = (cards: unknown) => validateFeedRequest("idea-collisions", { schemaVersion: 1, generatedAt: "2026-11-29", payload: { generatedAt: "2026-11-29", cards } }).ok;
    expect(pass([])).toBe(true);
    expect(pass([card, { ...card, id: "X-1a2b3c4e", ideaId: "IDEA-0009", resurfaced: { at: "2026-12-01", reason: "又被想起" }, kb: { name: "頁", quote: "引文", gap: false, excerpt: "摘錄" } }])).toBe(true);
    for (const bad of [{ id: "R-1a2b3c4d" }, { source: "IDEA-1" }, { title: "" }, { title: "長".repeat(61) }, { rejected: true }, { accepted: "yes" }, { insight: { ...card.insight, id: "x" } }, { kb: { ...card.kb, topic: "地籍" } }]) {
      expect(pass([{ ...card, ...bad }])).toBe(false);
    }
  });

  it("topic-nudges：新選填欄位（why／at／matchedBy／caseName／resumes）通過，舊格式仍合法，壞值或超量被擋", () => {
    const body = (payload: unknown) => ({ schemaVersion: 1, generatedAt: "2026-11-13", payload });
    const match = {
      forDate: "2026-11-13", topicId: "T1", name: "鑑界", path: ["法務"], published: true, point: "重點",
      triggers: [{ kind: "task", title: "送件", due: "2026-11-13" }], score: 80,
    };
    const old = { computedAt: "2026-11-13T10:00:00+08:00", date: "2026-11-13", matches: [match], recall: [] };
    expect(validateFeedRequest("topic-nudges", body(old)).ok).toBe(true);

    const resume = {
      forDate: "2026-11-13", at: "09:30", caseName: "王案", quietDays: 3, why: "停了三天",
      events: [{ date: "2026-11-10", title: "議價" }],
    };
    const next = {
      ...old,
      matches: [{ ...match, why: "今天要送件", at: "09:30", matchedBy: "case", caseName: "王案" }],
      resumes: [resume, { ...resume, at: null }],
    };
    expect(validateFeedRequest("topic-nudges", body(next)).ok).toBe(true);
    expect(validateFeedRequest("topic-nudges", body({ ...old, matches: Array(16).fill(match) })).ok).toBe(true);
    expect(validateFeedRequest("topic-nudges", body({ ...old, matches: [{ ...match, matchedBy: "terms", at: null, caseName: null }] })).ok).toBe(true);

    const m = (extra: object) => body({ ...old, matches: [{ ...match, ...extra }] });
    expect(validateFeedRequest("topic-nudges", m({ at: "24:00" })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", m({ why: "x".repeat(161) })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", m({ why: "" })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", m({ matchedBy: "other" })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", m({ caseName: "" })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", body({ ...old, matches: Array(17).fill(match) })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", body({ ...next, resumes: Array(7).fill(resume) })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", body({ ...next, resumes: [{ ...resume, quietDays: -1 }] })).ok).toBe(false);
    expect(validateFeedRequest("topic-nudges", body({ ...next, resumes: [{ ...resume, events: Array(4).fill({ date: "2026-11-10", title: "x" }) }] })).ok).toBe(false);
    const missing = { forDate: resume.forDate, at: resume.at, caseName: resume.caseName, why: resume.why, events: resume.events };
    expect(validateFeedRequest("topic-nudges", body({ ...next, resumes: [missing] })).ok).toBe(false);
  });
});
