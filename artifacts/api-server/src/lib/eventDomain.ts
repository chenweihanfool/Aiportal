// 事件領域（2026-12）：kb-pipeline pusher 從 Events frontmatter `domain:` 帶上來的字串。
// 去頭尾空白與引號、轉小寫後是 work／life／system 才輸出該值，其餘（含缺值、非字串）一律 null。
export const EVENT_DOMAINS = ["work", "life", "system"] as const;
export type EventDomain = (typeof EVENT_DOMAINS)[number];

export function sanitizeEventDomain(value: unknown): EventDomain | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/^["']+|["']+$/g, "").trim().toLowerCase();
  return (EVENT_DOMAINS as readonly string[]).includes(v) ? (v as EventDomain) : null;
}
