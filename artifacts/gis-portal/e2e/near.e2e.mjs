// 關係頁親近登記（6.2.0）真實瀏覽器驗證（手動執行，不在 CI）。假 API、全虛構資料。
//   BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… CHROMIUM_PATH=… node artifacts/gis-portal/e2e/near.e2e.mjs
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const req = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules') + '/')
let chromium
try { ({ chromium } = req('playwright')) } catch { ({ chromium } = req('playwright-core')) }
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/public')
const SHOTS = process.env.E2E_SHOTS_DIR || path.join(os.tmpdir(), 'near-e2e-shots')
fs.mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((rq, res) => {
  let p = path.join(DIST, new URL(rq.url, 'http://x').pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' })
  res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const results = []
const check = (name, ok) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`) }

const relation = { score: 70, careScore: 78, goodTimeScore: 50, breadthScore: 40, retired: false, joined: [], left: [], reconnected: [], others: [], core: [{ name: '家人甲', score: 9, lastDate: '2026-12-22', daysSince: 0, gapDays: 7, care: null, state: 'daily', pinned: true, daily: true, outDays: 0 }] }
const summaries = [
  { subsystemId: 'hhi', name: 'hhi', status: 'ok', fetchedAt: '2026-12-22T00:50:00Z', data: { displayedScore: 78, socialScore: 70, weights: {} } },
  { subsystemId: 'social-index', name: '關係', status: 'ok', fetchedAt: '2026-12-22T00:50:00Z', data: { socialScore: 70, relation } },
]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })

async function open(viewport, unlocked = true) {
  const ctx = await browser.newContext({ viewport })
  if (unlocked) await ctx.addInitScript(() => localStorage.setItem('portal_unlocked', 'tok-test'))
  const page = await ctx.newPage()
  const st = { days: [], posts: [], near: 0, dashboards: 0, fail: false, errors: [] }
  let id = 0
  page.on('pageerror', (e) => st.errors.push(e.message))
  await page.clock.setFixedTime(new Date('2026-12-21T17:00:00Z')) // 台北 12-22 01:00：UTC 還是前一天
  await page.route('**/*', async (route) => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname
    if (u.origin !== BASE) return route.abort()
    if (!p.startsWith('/api/')) return route.continue()
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (p.startsWith('/api/relation/near')) {
      st.near++
      if (st.fail) return json({ message: '伺服器忙碌' }, 500)
      if (r.method() === 'POST') { const { date } = r.postDataJSON(); st.posts.push(date); st.days.unshift({ id: ++id, date }); return json(st.days[0], 201) }
      if (r.method() === 'DELETE') { st.days = st.days.filter((d) => d.id !== Number(p.split('/').pop())); return route.fulfill({ status: 204 }) }
      return json({ days: st.days })
    }
    if (p === '/api/dashboard') { st.dashboards++; return json({ summaries: unlocked ? summaries : summaries.map((s) => ({ ...s, data: null })), unlocked }) }
    if (p === '/api/auth/status') return json({ authenticated: unlocked })
    if (p === '/api/sites') return json({ sites: [] })
    if (p === '/api/relation/marks') return json({ marks: [] })
    if (p === '/api/happiness/history') return json({ history: [] })
    return json({}, 404)
  })
  await page.goto(`${BASE}/#dim/social`)
  return { ctx, page, st }
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
  const { ctx, page, st } = await open(viewport)
  const box = page.getByTestId('near-log')
  await box.waitFor({ timeout: 30000 })
  const today = box.getByRole('button', { name: '今天親近' }), yest = box.getByRole('button', { name: '昨天', exact: true }), fix = box.getByRole('button', { name: '更正' })
  check(`${name}：一開始沒有按下，也看不到日期`, (await today.getAttribute('aria-pressed')) === 'false' && !/\d{4}-\d{2}/.test(await box.innerText()))
  const before = st.dashboards
  await today.dblclick()
  await page.waitForFunction(() => document.querySelector('[data-testid="near-log"] [aria-pressed="true"]'))
  check(`${name}：連點只送一次，日期是台北的今天`, st.posts.join() === '2026-12-22')
  check(`${name}：登記後重抓分數`, st.dashboards > before)
  await today.click()
  check(`${name}：再按不重送`, st.posts.length === 1 && (await box.innerText()).includes('今天已經記過了'))
  await yest.click()
  await box.getByText('記好了').waitFor()
  check(`${name}：昨天送出前一天`, st.posts[1] === '2026-12-21')
  await fix.click()
  await box.getByRole('button', { name: '刪除 2026-12-21' }).click()
  await box.getByText('已刪除').waitFor()
  await page.waitForFunction(() => !document.querySelector('[aria-label="刪除 2026-12-21"]'))
  check(`${name}：更正只刪那一筆`, st.days.map((d) => d.date).join() === '2026-12-22' && (await today.getAttribute('aria-pressed')) === 'true')
  st.fail = true
  await yest.click()
  await box.getByRole('alert').waitFor()
  check(`${name}：失敗時顯示訊息、不假裝成功`, (await box.getByRole('alert').innerText()).includes('伺服器忙碌') && (await yest.getAttribute('aria-pressed')) === 'false')
  check(`${name}：沒有橫向捲動、沒有程式錯誤`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) && st.errors.length === 0)
  await box.scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(SHOTS, `near-${name}.png`) })
  await ctx.close()
}
{
  const { ctx, page, st } = await open({ width: 1280, height: 900 }, false)
  await page.waitForTimeout(2500)
  check('未解鎖：看不到登記，也不去讀', (await page.getByTestId('near-log').count()) === 0 && st.near === 0)
  await ctx.close()
}
await browser.close()
server.close()
console.log(`${results.filter(Boolean).length}/${results.length} PASS`)
process.exit(results.every(Boolean) ? 0 : 1)
