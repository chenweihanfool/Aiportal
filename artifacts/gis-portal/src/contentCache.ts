// 沒變的內容不重新下載：看過的 GET 回應記在記憶體，下次帶版本去問，伺服器回 204 就用手上這份。
// 在 main.tsx 裝一次，所有頁面照常用 fetch 就有，新頁面不必另外處理。只記在記憶體（重新整理、登出就清掉），不寫磁碟。
const MAX_CHARS = 12_000_000

interface Entry { text: string; version: string; clocks: string[] }

export function withContentCache(origin: typeof fetch, apiPrefix: string): typeof fetch {
  const seen = new Map<string, Entry>()
  let size = 0
  const drop = (key: string) => { const e = seen.get(key); if (e) { size -= e.text.length; seen.delete(key) } }
  const keep = (key: string, e: Entry) => {
    drop(key)
    if (e.text.length > MAX_CHARS / 2) return
    seen.set(key, e)
    size += e.text.length
    for (const k of seen.keys()) { if (size <= MAX_CHARS) break; drop(k) } // Map 依放入順序，先丟最久沒用的
  }
  const reply = (text: string, version: string) => new Response(text, { status: 200, headers: { 'content-type': 'application/json', 'x-content-version': version } })
  const clocksOf = (r: Response) => (r.headers.get('x-content-clocks') ?? '').split(',').filter(Boolean)

  return async (input, init) => {
    if (typeof input !== 'string' || !input.startsWith(apiPrefix) || (init?.method ?? 'GET').toUpperCase() !== 'GET') return origin(input, init)
    const headers = new Headers(init?.headers)
    const key = `${headers.get('x-admin-password') ?? ''}\n${input}` // 換了身分就是另一份
    const had = seen.get(key)
    if (had) headers.set('x-have-version', had.version)
    const r = await origin(input, had ? { ...init, headers } : init)
    const version = r.headers.get('x-content-version')
    if (r.status === 204 && had && version === had.version) {
      const now = clocksOf(r)
      const text = now.length === had.clocks.length ? had.clocks.reduce((t, c, i) => t.replaceAll(`"${c}"`, `"${now[i]}"`), had.text) : had.text
      keep(key, { text, version, clocks: now.length === had.clocks.length ? now : had.clocks })
      return reply(text, version)
    }
    if (r.status === 401 || r.status === 403) { seen.clear(); size = 0; return r } // 登入失效：手上的私人內容全部丟掉
    if (!r.ok || r.status === 204 || !version) { drop(key); return r }
    const text = await r.text()
    keep(key, { text, version, clocks: clocksOf(r) })
    return reply(text, version)
  }
}
