import { describe, expect, it } from "vitest";
import { diaryParts, diaryTitle } from "./diaryOriginal";

describe("diaryParts", () => {
  it("Logseq：有子項的自成一段，零散單行併在一起；格式記號拿掉、字不改", () => {
    const P = diaryParts("---\ndate: 2023-08-28\nsource: logseq\n---\n\n- DONE 跳[[繩]]500下\n  SCHEDULED: <2023-09-02 Sat>\n  id:: 64ec\n\t- 第一輪 07:24\n\t\t- 膝蓋有點**酸**\n- 淨水器換濾心\n- 買&lt;大&gt;濾心\n");
    expect(P).toEqual([
      { t: "✓ 跳繩500下", say: ["排在 2023-09-02", "第一輪 07:24", "・膝蓋有點酸"], pics: [], links: [] },
      { t: "淨水器換濾心", say: ["買<大>濾心"], pics: [], links: [] },
    ]);
  });
  it("OneNote 匯出：日期與時刻不當題名，圖片與連結收好", () => {
    const P = diaryParts("- 2020年11月13日\n- 下午 11:46\n- 幫家人掛號\n- ![[附件/logseq/單子 1.jpg]]\n- [[附件/logseq/說明.pdf]]\n- [醫院](https://example.com/a_(1))\n- {{video https://example.org/v}}\n");
    expect(P).toHaveLength(1);
    expect(P[0]).toMatchObject({ t: "幫家人掛號", pics: ["附件/logseq/單子 1.jpg"], links: [{ t: "醫院", href: "https://example.com/a_(1)" }, { t: "example.org", href: "https://example.org/v" }] });
    expect(P[0]!.say).toEqual(["下午 11:46", "附件：說明.pdf", "醫院", "（example.org）"]);
  });
  it("Tana：外殼與狀態欄拿掉，AI 寫的另成一段標明，不混進他寫的", () => {
    const P = diaryParts("# 2026-03-20 #day\n- Fri, 20 Mar 2026 #day\n  - **今日筆記**: \n    - 去[看展](tana:abc) #note\n      - 20260320_1.jpg\n      - **狀態**: \n        - [已完成](tana:x)\n      - **AI 續寫**: \n        - 這展覽很有深度\n  - **今日亮點**: 看展真好 #每日亮點\n");
    expect(P.map((p) => [p.t, p.say, p.ai])).toEqual([
      ["去看展", ["（當時附了 1 個檔案，這裡看不到）"], undefined],
      ["當天 AI 寫的", ["・這展覽很有深度", "看展真好 #每日亮點"].map((x) => expect.stringContaining(x.replace("・", ""))), true],
    ]);
  });
  it("他寫的「今日亮點很多」不算 AI；跨行註解、小一級的 AI 區、另一種圖片寫法都認得", () => {
    const P = diaryParts("- 今日亮點很多，我去了海邊\n  - 看到海豚\n- 前 <!-- 多行\n註解 --> 後\n- ![](附件/b%20c.jpg)\n### 🤖 AI 處理區\n- 機器寫的\n\n- 也是機器\n#### 細項\n- 機器細項\n### 我的\n- 我自己寫的\n## 晚上\n- 回家\n");
    expect(P.some((p) => p.ai)).toBe(false);
    const all = JSON.stringify(P); for (const x of ["今日亮點很多，我去了海邊", "看到海豚", "前 後", "附件/b c.jpg", "我自己寫的", "晚上", "回家"]) expect(all).toContain(x);
    expect(all).not.toMatch(/機器|註解/);
  });
  it("快速擷取的工具字樣拿掉，時刻後面的完成記號認得", () => {
    expect(diaryParts("- **14:02** [[quick capture]]: DONE 送件\n\t- **17:24** [[quick capture]]: ![[附件/logseq/a.jpg]]\n")[0]).toMatchObject({ t: "14:02 ✓ 送件", say: ["17:24"], pics: ["附件/logseq/a.jpg"] });
  });
  it("補匯入的完整版已經有的，不從節錄再放一次；節錄獨有的留著", () => {
    const P = diaryParts("## 日記內容\n\n- Thu, 10 Jul 2025 #day\n  - 報差\n    - 已報 #note\n  - 只在節錄裡的事\n\n## Tana 完整內容（2027-01-01 補匯入）\n\n  - [報差]\n    - 已報 #note\n    - 三天\n");
    expect(P.map((p) => [p.t, p.say])).toEqual([["報差", ["已報", "三天"]], ["只在節錄裡的事", []]]);
  });
  it("AI 處理區不算日記；只有它或只有樣板提示的那天沒有題名", () => {
    const only = "# 2026-09-01\n\n## 👤 人類編輯區\n\n（你在這裡寫）\n\n---\n\n## 🤖 AI 處理區\n\n### 22:00 洞察\n- 他今天很忙\n";
    expect(diaryParts(only)).toEqual([]); expect(diaryTitle(only)).toBeNull(); expect(diaryTitle("")).toBeNull();
    expect(diaryTitle(only.replace("（你在這裡寫）", "早上去跑步"))).toBe("早上去跑步");
  });
  it("句首是當天日期就拿掉，別天的日期與檔名留著", () => {
    const P = diaryParts("- 20211216動物園\n- 20211216\n- 20211220回家\n- 排隊\n- DONE 票\n  SCHEDULED: <2021-12-16 Thu>\n- 20211216_0930.txt\n", "2021-12-16");
    expect(P.map((p) => [p.t, p.say])).toEqual([["動物園", ["20211220回家", "排隊"]], ["✓ 票", []], ["20211216_0930.txt", []]]);
    expect(diaryTitle("- 20211229\n", "2021-12-29")).toBeNull();
  });
  it("只有照片的那天也列得出來；不安全的連結不收", () => {
    expect(diaryParts("- ![[附件/logseq/a.png]]\n- ![[附件/logseq/b.png]]\n")[0]).toMatchObject({ t: "照片 2 張", say: [], pics: ["附件/logseq/a.png", "附件/logseq/b.png"] });
    expect(diaryParts("- [點我](javascript:alert(1))\n")[0]!.links).toEqual([]);
  });
});
