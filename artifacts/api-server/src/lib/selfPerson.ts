// 使用者本人：每件事都跟他有關，不當人物列出來。名單要跟 gis-portal 的 selfModel.ts 一致。
export const SELF_PERSON_NAME = "陳韋翰";
const SELF_NAMES: ReadonlySet<string> = new Set([SELF_PERSON_NAME, "使用者", "我", "自己"]);
export const isSelfPerson = (name: string | null | undefined): boolean => typeof name === "string" && SELF_NAMES.has(name.trim());
