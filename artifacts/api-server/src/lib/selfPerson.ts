// 使用者本人：每件事都跟他有關，不當人物列出來。名單要跟 gis-portal 的 selfModel.ts 一致。
const SELF_NAMES: ReadonlySet<string> = new Set(["陳韋翰", "使用者", "我", "自己"]);
export const isSelfPerson = (name: string | null | undefined): boolean => typeof name === "string" && SELF_NAMES.has(name.trim());
/** 名單裡本人佔了幾個（同一別名重複只算一次） */
export const selfCount = (names: readonly string[]): number => new Set(names.filter(isSelfPerson).map((n) => n.trim())).size;
