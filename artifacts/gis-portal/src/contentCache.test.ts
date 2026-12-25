import { describe, expect, it, vi } from 'vitest'
import { withContentCache } from './contentCache'

const answer = (body: unknown, version: string, clocks = '') => new Response(JSON.stringify(body), { headers: { 'x-content-version': version, 'x-content-clocks': clocks } })
const same = (version: string, clocks = '') => new Response(null, { status: 204, headers: { 'x-content-version': version, 'x-content-clocks': clocks } })
const sent = (f: ReturnType<typeof vi.fn>, i: number) => new Headers((f.mock.calls[i]![1] as RequestInit | undefined)?.headers).get('x-have-version')

describe('withContentCache', () => {
  it('第二次帶版本去問，沒變就用手上那份，只換確認時間', async () => {
    const f = vi.fn().mockResolvedValueOnce(answer({ at: 'T1', n: 1 }, 'v1', 'T1')).mockResolvedValueOnce(same('v1', 'T2')).mockResolvedValueOnce(same('v1', 'T3'))
    const g = withContentCache(f as never, '/api/')
    expect(await (await g('/api/a')).json()).toEqual({ at: 'T1', n: 1 })
    expect(sent(f, 0)).toBeNull()
    const r = await g('/api/a')
    expect([r.status, r.ok, await r.json()]).toEqual([200, true, { at: 'T2', n: 1 }])
    expect(sent(f, 1)).toBe('v1')
    expect(await (await g('/api/a')).json()).toEqual({ at: 'T3', n: 1 })
  })
  it('內容變了用新的；換身分不共用；失敗就忘掉', async () => {
    const f = vi.fn().mockResolvedValueOnce(answer(1, 'v1')).mockResolvedValueOnce(answer(2, 'v2')).mockResolvedValueOnce(answer(3, 'v3'))
      .mockResolvedValueOnce(new Response('{}', { status: 403 })).mockResolvedValueOnce(answer(4, 'v4'))
    const g = withContentCache(f as never, '/api/')
    const as = (pw: string) => ({ headers: { 'x-admin-password': pw } })
    await g('/api/a', as('x'))
    expect(await (await g('/api/a', as('x'))).json()).toBe(2)
    await g('/api/a', as('y'))
    expect(sent(f, 2)).toBeNull()
    expect((await g('/api/a', as('x'))).status).toBe(403)
    await g('/api/a', as('x'))
    expect(sent(f, 4)).toBeNull()
  })
  it('登入失效時全部丟掉；沒有手上那份卻收到 204 就原樣交回', async () => {
    const f = vi.fn().mockResolvedValueOnce(answer(1, 'v1')).mockResolvedValueOnce(new Response('{}', { status: 401 })).mockResolvedValueOnce(answer(1, 'v1')).mockResolvedValueOnce(same('v9'))
    const g = withContentCache(f as never, '/api/')
    await g('/api/a'); await g('/api/b'); await g('/api/a')
    expect(sent(f, 2)).toBeNull()
    expect((await g('/api/c')).status).toBe(204)
  })
  it('寫入、別的網址、沒有版本的回應原樣放行', async () => {
    const f = vi.fn().mockImplementation(async () => answer(1, 'v1'))
    const g = withContentCache(f as never, '/api/')
    await g('/api/a', { method: 'POST' }); await g('/api/a', { method: 'POST' }); await g('/other'); await g('/other')
    for (let i = 0; i < 4; i++) expect(sent(f, i)).toBeNull()
    const raw = new Response('x')
    expect(await withContentCache((async () => raw) as never, '/api/')('/api/b')).toBe(raw)
  })
})
