// 日記原文 → 海上讀得下去的段落。給「沒有日報、但那天有寫日記」的日子用（2019 起的 Logseq、Tana 與手寫日記）。
// 純函式。只拿掉格式記號、流水屬性與 AI 處理區；他寫的字不改、不摘要。Tana 裡 AI 續寫的內容另成一段標明。

export interface DiaryPart {
  /** 這一段的第一句，當小標 */
  t: string;
  say: string[];
  /** 附件路徑（附件/…），走 /api/hermes-attachment */
  pics: string[];
  links: Array<{ t: string; href: string }>;
  /** AI 寫的，不是他寫的 */
  ai?: true;
}
interface Node { w: number; raw: string; kids: Node[] }

const DATE = String.raw`(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{4}年\d{1,2}月\d{1,2}日|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{1,2} [A-Z][a-z]{2}(?: \d{4})?)`;
const ONLY_DATE = new RegExp(`^${DATE}$`);
const AI_NODE = /^(?:AI ?續寫|今日亮點|每日亮點)(?:\s*[:：]|\s*$|(?=\s+#))/;
const PROP_NODE = /^(?:狀態|到期日)\s*[:：]?$/;
const SHELL_NODE = /^(?:內容|今日筆記|日記內容)\s*[:：]?$/;
const IMG = /\.(?:png|jpe?g|gif|webp)$/i;
const FILE_LINE = /^[^/\\]{1,120}\.(?:png|jpe?g|gif|webp|heic|mp4|mov|m4a|mp3|pdf|csv|docx?|xlsx?|zip)$/i;
const MAX_LINKS = 8;

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#?39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "連結"; } };

interface Bag { pics: string[]; links: Array<{ t: string; href: string }>; files: number }

/** 當天的日期寫在句首（20211216動物園）就拿掉：那天是哪一天，畫面上已經有了。別天的日期留著 */
function dropOwnDate(s: string, day: string): string {
  const [y, m, d] = day.split("-"); if (!d) return s; const M = String(Number(m)), D = String(Number(d));
  for (const x of [`${y}${m}${d}`, `${y}-${m}-${d}`, `${y}/${m}/${d}`, `${y}年${M}月${D}日`, `${y}年${m}月${d}日`]) if (s.startsWith(x) && !/^\d|^[-_]/.test(s.slice(x.length))) return s.slice(x.length).replace(/^[\s,，:：]+/, "");
  return s;
}

/** 一行原文 → 看得懂的字；圖片與連結收進 bag */
function cleanLine(raw: string, bag: Bag): string {
  let s = decode(raw.replace(/<!--.*?-->/g, ""));
  const link = (t: string, href: string) => { if (/^https?:\/\//.test(href) && !bag.links.some((x) => x.href === href)) bag.links.push({ t, href }); };
  const file = (p: string) => { const name = p.split("/").pop()!; if (p.startsWith("附件/") && IMG.test(p)) { if (!bag.pics.includes(p)) bag.pics.push(p); return ""; } return `附件：${name}`; };
  s = s.replace(/\{\{(?:video|youtube)\s+(https?:\/\/\S+?)\}\}/g, "$1").replace(/\{\{.*?\}\}/g, "")
    .replace(/\]\((?:tana|node|logseq):[^)]*\)/g, "]")
    .replace(/<\/?(?:table|colgroup|col|thead|tbody|tr|td|th|br|p|div|span|font|b|i|u|strong|em)\b[^<>]*>/gi, " ")
    .replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, p: string) => file(p.trim()))
    .replace(/\[\[(附件\/[^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, p: string) => file(p.trim()))
    .replace(/\[\[(?:[^[\]|]*\|)?([^[\]]*)\]\]/g, "$1").replace(/\[\[|\]\]/g, "")
    .replace(/!\[[^\]]*\]\((\S*?)\)/g, (_, u: string) => { if (u.startsWith("附件/")) { try { return file(decodeURIComponent(u)); } catch { return file(u); } } link(`圖片：${host(u)}`, u); return ""; })
    .replace(/\[([^\]]*)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/g, (_, t: string, u: string) => { const n = t.trim() || host(u); link(n, u); return n; })
    .replace(/<?(https?:\/\/[^\s<>{}（）「」，。、]+)>?/g, (_, u: string) => { link(host(u), u); return `（${host(u)}）`; })
    .replace(/\(\([0-9a-f-]{36}\)\)/g, "")
    .replace(/(\*\*|==|~~|`)(.*?)\1/g, "$2").replace(/\*\*/g, "").replace(/\\([_*~[\]>#])/g, "$1")
    .replace(/(^|\s)#(?:note|day|task)(?:[,，]|(?=\s|$))/g, "$1").replace(/^(?:>\s*)+/, "")
    .replace(/^\[x\]\s*/i, "✓ ").replace(/^\[ \]\s*/, "☐ ").replace(/\bquick capture:\s*/, "").replace(/^(\d{1,2}:\d{2}\s+)?DONE\s+/, "$1✓ ").replace(/^(\d{1,2}:\d{2}\s+)?(?:TODO|LATER|NOW|DOING|WAITING)\s+/, "$1☐ ")
    .replace(/\[([^[\]]*\p{Script=Han}[^[\]]*)\]/gu, "$1").replace(/\s+/g, " ").trim();
  if (/^\|.*\|$/.test(s)) s = /^[|\s:-]+$/.test(s) ? "" : s.slice(1, -1).split("|").map((x) => x.trim()).filter(Boolean).join("｜");
  return /^(?:[✓☐]|[-*+>•|#\s]+)?$/.test(s) ? "" : s;
}

/** 照縮排長成樹；沒有項目符號的續行掛在它上面那一項 */
function treeOf(md: string): Node[] {
  const root: Node = { w: -1, raw: "", kids: [] }, stack = [root];
  for (const line of md.split("\n")) {
    const m = /^([ \t]*)(.*)$/.exec(line)!, w = m[1]!.replace(/\t/g, "  ").length; let s = m[2]!.trim();
    while (/^(?:[-*+]|\d{1,2}\.)\s+(?=[-*+]\s)/.test(s)) s = s.replace(/^\S+\s+/, "");
    s = s.replace(/^[-*+](?:\s+|$)/, "").replace(/^#{1,6}\s+/, "");
    if (!s || /^(?:-{3,}|```.*|:LOGBOOK:|:END:|CLOCK:.*)$/.test(s)) continue;
    if (/^\.?[\w-]+:: ?/.test(s) || /^（你在這裡/.test(s)) continue; // Logseq 屬性、樣板提示
    const day = /^(?:SCHEDULED|DEADLINE): <(\d{4}-\d\d-\d\d)/.exec(s); if (day) s = `排在 ${day[1]}`;
    while (stack[stack.length - 1]!.w >= w) stack.pop();
    const n = { w, raw: s, kids: [] }; stack[stack.length - 1]!.kids.push(n); stack.push(n);
  }
  return root.kids;
}

/** 拆掉外殼（日期、「內容」「今日筆記」）、丟掉流水屬性，AI 寫的另外放 */
function unwrap(nodes: Node[], ai: Node[]): Node[] {
  return nodes.flatMap((n) => {
    const s = n.raw.replace(/<!--.*?-->/g, "").replace(/\*\*/g, "").replace(/(^|\s)#day\b/g, "").trim();
    if (AI_NODE.test(s)) { ai.push({ ...n, raw: s.replace(AI_NODE, "").trim() }); return []; }
    if (PROP_NODE.test(s)) return [];
    const kids = unwrap(n.kids, ai);
    return SHELL_NODE.test(s) || ONLY_DATE.test(s) ? kids : [{ ...n, kids }];
  });
}

function partOf(nodes: Node[], day: string, ai = false): DiaryPart | null {
  const bag: Bag = { pics: [], links: [], files: 0 }, lines: string[] = [];
  const walk = (L: Node[], depth: number) => { for (const n of L) {
    const s = dropOwnDate(cleanLine(n.raw, bag), day);
    if (s === `排在 ${day}`) { /* 就是當天 */ } else if (FILE_LINE.test(s) && !s.startsWith("附件：")) bag.files++; else if (s) lines.push(depth > 1 ? `・${s}` : s);
    walk(n.kids, depth + 1);
  } };
  walk(nodes, 0);
  if (bag.files) lines.push(`（當時附了 ${bag.files} 個檔案，這裡看不到）`);
  const links = bag.links.slice(0, MAX_LINKS);
  if (!lines.length && !bag.pics.length && !links.length) return null;
  const plain = /^(?:[上下]午\s*)?\d{1,2}:\d{2}$|^（.*）$|^排在 |^・/, i = lines.findIndex((x) => !plain.test(x));
  if (ai) return { t: "當天 AI 寫的", say: lines, pics: bag.pics, links, ai: true };
  const t = i >= 0 ? lines.splice(i, 1)[0]! : bag.pics.length ? `照片 ${bag.pics.length} 張` : lines.shift() ?? links[0]!.t;
  return { t, say: lines, pics: bag.pics, links };
}

/** 有子項的自成一段；零散的單行併在一起 */
function partsOf(nodes: Node[], day: string): DiaryPart[] {
  const out: Node[][] = []; let loose: Node[] | null = null;
  for (const n of nodes) { if (n.kids.length) { out.push([n]); loose = null; } else if (loose) loose.push(n); else out.push(loose = [n]); }
  return out.map((g) => partOf(g, day)).filter((x): x is DiaryPart => !!x);
}

const norm = (s: string) => decode(s).replace(/<!--.*?-->/g, "").replace(new RegExp(DATE, "g"), "").replace(/#\S+/g, "").replace(/[^\p{L}\p{N}]/gu, "");
/** 補匯入的完整版已經有的行，就不從早先的節錄再放一次 */
function leftover(nodes: Node[], have: string): Node[] {
  return nodes.flatMap((n) => { const kids = leftover(n.kids, have), k = norm(n.raw); return k && !have.includes(k) ? [{ ...n, kids }] : kids; });
}

/** 小一級的 AI 區（### 🤖）：丟到下一個同級或更大的標題為止 */
function dropAiHeads(md: string): string {
  let lv = 0;
  return md.split("\n").filter((l) => { const h = /^(#{1,6}) +(.*)/.exec(l); if (h && (!lv || h[1]!.length <= lv)) lv = h[1]!.length > 2 && /^(?:🤖|🧬)/u.test(h[2]!) ? h[1]!.length : 0; return !lv; }).join("\n");
}

/** 日記全文 → 段落。只有 AI 處理區、或整理後什麼都不剩 → 空陣列 */
export function diaryParts(md: string, day = ""): DiaryPart[] {
  const text = dropAiHeads(String(md ?? "").replace(/\r/g, "").replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/<!--[\s\S]*?-->/g, ""));
  const own: string[] = []; let full: string | null = null;
  for (const sec of text.split(/^(?=## )/m)) {
    const head = /^## (.*)/.exec(sec)?.[1] ?? "", body = head ? sec.slice(sec.indexOf("\n") + 1 || sec.length) : sec;
    if (/^(?:🤖|🧬)/u.test(head)) continue;
    if (/^Tana 完整內容/.test(head)) { full = (full ?? "") + body; continue; }
    own.push(/^(?:日記內容|👤.*)$/u.test(head) || !head ? body : `- ${head}\n${body.replace(/^/gm, "  ")}`);
  }
  const ai: Node[] = [];
  let nodes = unwrap(treeOf(own.join("\n")), ai);
  if (full !== null) {
    const have = norm(full), fullAi: Node[] = [], main = unwrap(treeOf(full), fullAi), rest = leftover(nodes, have), restAi = leftover(ai, have);
    nodes = [...main, ...rest]; ai.splice(0, ai.length, ...fullAi, ...restAi);
  }
  const parts = partsOf(nodes, day), said = partOf(ai, day, true);
  return said && said.say.length ? [...parts, said] : parts;
}

/** 清單上的題名；沒有他自己寫的內容 → null（那天不列） */
export function diaryTitle(md: string, day = ""): string | null {
  const t = diaryParts(md, day).find((p) => !p.ai)?.t;
  return t ? [...t].slice(0, 60).join("") : null;
}
