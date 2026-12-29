// 判斷的航線：讀進來的資料少了哪一塊就不收那一筆，不補字。用過的每一次一定要有原文。
import type { SeaUse, SeaUseStep } from './seaThingData'

export const USE_ROLES = ['born', 'used', 'changed', 'kept', 'other', 'unknown', 'doubt', 'next', 'owe'] as const
const S = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const recs = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])
const ISO = /^\d{4}-\d{2}-\d{2}$/

function step(s: Record<string, unknown>, fallback: string): SeaUseStep | null {
  const id = S(s.id), t = S(s.t), role = S(s.role), d = S(s.d)
  if (!id || !t) return null
  return {
    id, t, d: ISO.test(d) ? d : '', case: S(s.case), ev: S(s.ev), role: (USE_ROLES as readonly string[]).includes(role) ? role : fallback,
    met: S(s.met), chose: S(s.chose), got: S(s.got), gotS: S(s.gotS), off: S(s.off), quote: S(s.quote), from: S(s.from), guess: s.guess === true, stop: S(s.stop), hand: s.hand === true,
  }
}

/** 沒有原文的那一次不收；一次都不剩的判斷不收 */
export function parseUses(raw: unknown): SeaUse[] {
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return recs(root.uses).map((u) => ({
    id: S(u.id), t: S(u.t), s: S(u.s), rule: S(u.rule) || S(u.t), why: S(u.why), star: S(u.star),
    steps: recs(u.steps).map((s) => step(s, 'used')).filter((s): s is SeaUseStep => !!s && !!s.quote),
    next: recs(u.next).map((s) => step(s, 'next')).filter((s): s is SeaUseStep => !!s),
  })).filter((u) => u.id && u.t && u.steps.length > 0)
}
