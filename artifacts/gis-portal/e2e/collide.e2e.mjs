// 可能的想法（4.2.0）真實瀏覽器驗證（手動執行；不在 CI 內）。假 API、虛構資料。執行方式同 ideas.e2e.mjs。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules') + '/')('playwright')
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/public')
const SHOTS = process.env.E2E_SHOTS_DIR || '/tmp/collide-e2e-shots'
fs.mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((req, res) => {
  let p = path.join(DIST, new URL(req.url, 'http://x').pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`, PWD = 'tok-test'
const results = []
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`) }
const I = (n) => `IDEA-${String(n).padStart(4, '0')}`, X = (n) => `X-${n.toString(16).padStart(8, '0')}`
const IDEAS = Array.from({ length: 12 }, (_, i) => ({
  id: I(i + 1), title: `虛構想法第 ${i + 1} 則`, category: '系統', dimension: null, source: '我', why: '虛構原因', value: 3, effort: 2, status: 'new', bornAt: `2026-11-${String(i + 5).padStart(2, '0')}T08:00:00+08:00`,
  lastMentioned: '2026-11-20T08:00:00+08:00', mentions: 1, backfill: false, days: ['2026-11-20'], history: [{ status: 'new', at: '2026-11-20T08:00:00+08:00' }], score: 9, scoreWhy: [], weakBoost: false,
}))
const DAY = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10)
const CARD = (n, over = {}) => ({
  id: X(n), title: `虛構的可能想法第 ${n} 張：把兩件事放在一起`, why: '虛構的原因，說明三項怎麼撞在一起，寫長一點看換行。'.repeat(2), idea: '虛構的具體做法，寫長一點看換行會不會壞掉。'.repeat(3), step: '虛構的一步', risk: '虛構的問題',
  since: DAY(-1), accepted: false, source: I(3), insight: { id: 'INS-2026-11-01-0a1b2c3d', date: '2026-11-01', quote: '虛構的心得原話', verbatim: true },
  kb: n % 2 ? { name: '虛構題目', quote: '虛構的條目', gap: true, topic: 'T20261105-22', claim: 'c025' } : { name: '虛構概念頁', quote: '虛構的引文', gap: false, excerpt: '虛構的摘錄' }, ...over,
})
const CARDS = [CARD(1), CARD(2), CARD(3), CARD(4), CARD(5, { source: I(5), accepted: true, ideaId: I(12) }), CARD(6, { source: I(6), resurfaced: { at: DAY(0), reason: '「虛構想法第 6 則」又被想起一次' } }), CARD(7, { source: I(7), since: DAY(-30) })]
const MAP = { generatedAt: '2026-11-29', threads: [{ id: 'kb', name: '知識庫' }], places: IDEAS.map((x) => ({ idea: x.id, thread: 'kb' })), links: [{ id: 'R-00000001', a: I(3), b: I(8), kind: 'grow', text: '虛構理由', src: 'ai', status: 'proposed', since: '2026-11-29' }, { id: 'R-00000002', a: I(5), b: I(12), kind: 'grow', text: '碰撞收下', src: 'rec', status: 'proposed', since: '2026-11-29' }] }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, channel: process.env.CHROMIUM_PATH ? undefined : 'chrome', args: ['--no-sandbox'] })
async function open(viewport, { hash = '', colorScheme = 'dark', cards = CARDS, code = 200, unlocked = true, initScript = null } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme })
  if (unlocked) await ctx.addInitScript((x) => { localStorage.setItem('portal_unlocked', x); localStorage.setItem('home-style', 'classic') }, PWD)
  await ctx.addInitScript(() => localStorage.setItem('hm-layout', 'v3'))
  if (initScript) await ctx.addInitScript(initScript)
  const page = await ctx.newPage(), errors = [], st = { rows: [], posts: [], failNext: false }
  page.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 400)))
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname
    const json = (o, c = 200) => route.fulfill({ status: c, contentType: 'application/json', body: JSON.stringify(o) })
    if (p === '/api/sites') return json({ sites: [] })
    if (p === '/api/dashboard') return json({ summaries: [], unlocked })
    if (route.request().headers()['x-admin-password'] !== PWD) return json({}, 403)
    if (p === '/api/hermes-ideas') return json({ available: true, generatedAt: '2026-11-29', receivedAt: new Date().toISOString(), weakest: null, ideas: IDEAS, top: [I(3)], weeks: [], mind: null, mindCombined: null, mindShadow: [] })
    if (p === '/api/feed/idea-map') return json({ available: true, payload: MAP })
    if (p === '/api/feed/idea-collisions') return code === 200 ? json({ available: true, payload: { generatedAt: '2026-11-29', cards } }) : json({}, code)
    if (p === '/api/insights/weave/verdicts') {
      if (route.request().method() !== 'POST') return json({ verdicts: st.rows })
      const b = JSON.parse(route.request().postData())
      st.posts.push(b)
      if (st.failNext) { st.failNext = false; return json({}, 500) }
      st.rows.push({ id: st.rows.length + 1, ...b, createdAt: new Date().toISOString() })
      return json({ id: st.rows.length }, 201)
    }
    if (p === '/api/insights') return json({ total: 0, thisMonth: 0, clusters: [], insights: [] })
    if (p === '/api/happiness/history') return json({ history: [] })
    return json({}, 404)
  })
  await page.goto(BASE + '/' + hash)
  return { ctx, page, errors, st }
}
const hashOf = (p) => p.evaluate(() => location.hash)
const noH = (p) => p.evaluate(() => { const r = document.querySelector('.im-page') || document.querySelector('.ip-scroll'); return document.documentElement.scrollWidth <= innerWidth + 1 && (!r || r.scrollWidth <= r.clientWidth + 1) })
try {
  for (const [w, h, scheme] of [[1920, 1000, 'dark'], [1280, 800, 'light'], [390, 844, 'dark']]) {
    const T = `${w} ${scheme}`
    let { ctx, page, errors, st } = await open({ width: w, height: h }, { colorScheme: scheme })
    const home = page.locator('[data-testid="cx-home"]')
    await home.waitFor({ timeout: 15000 })
    check(`${T}：首頁先給再浮現的那張並寫原因`, (await home.getAttribute('data-id')) === X(6) && /又想起它：.*又被想起/.test(await home.innerText()))
    check(`${T}：沒有任何否決／沒感覺／關閉`, !/沒感覺|不要|略過|關閉|否決|✕/.test(await home.innerText()) && (await home.locator('button').allInnerTexts()).every((t) => /看全部|收下|換一張/.test(t)), (await home.locator('button').allInnerTexts()).join('｜'))
    const seenIds = new Set([X(6)])
    for (let i = 0; i < 4; i++) { await home.locator('[data-act="next"]').click(); seenIds.add(await home.getAttribute('data-id')) }
    check(`${T}：換一張輪完 5 張沒收下的、已收下的不出現`, seenIds.size === 5 && !seenIds.has(X(5)), [...seenIds].join())
    const cur = await home.getAttribute('data-id')
    await page.reload(); await home.waitFor()
    check(`${T}：重新整理停在同一張`, (await home.getAttribute('data-id')) === cur)
    await home.locator('summary').first().click()
    check(`${T}：展開看得到三個來源與一步`, /想法 IDEA-/.test(await home.innerText()) && /心得 11\/1 原話/.test(await home.innerText()) && /最小一步/.test(await home.innerText()))
    await home.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, `home-${w}.png`) })
    await home.locator('[data-act="accept"]').click()
    check(`${T}：收下送 ok、停在同一張、可取消`, st.posts.at(-1).verdict === 'ok' && st.posts.at(-1).itemId === cur && /已收下，十分鐘內會進想法庫/.test(await home.innerText()) && (await home.getAttribute('data-id')) === cur)
    await home.locator('[data-act="undo"]').click()
    check(`${T}：取消送 undo`, st.posts.at(-1).verdict === 'undo' && (await home.locator('[data-act="accept"]').count()) === 1)
    st.failNext = true
    await home.locator('[data-act="accept"]').click(); await home.locator('.cx-retry').waitFor()
    check(`${T}：沒送出會還原並可重試`, (await home.locator('[data-act="accept"]').count()) === 1)
    await home.locator('.cx-retry').click(); await page.waitForTimeout(150)
    check(`${T}：重試成功`, (await home.locator('.cx-retry').count()) === 0 && /已收下/.test(await home.innerText()))
    check(`${T}：首頁沒有橫向捲動`, await noH(page))
    // 首頁展開來源、跳走再按上一頁：展開狀態與捲動都要還原
    const scr = () => page.evaluate(() => { const a = document.querySelector('.ip-scroll'); return (/auto|scroll/.test(getComputedStyle(a).overflowY) ? a : document.querySelector('.ip-shell')).scrollTop })
    const src = home.locator('li[data-k="insight"] a'); await src.scrollIntoViewIfNeeded()
    const hs0 = await scr()
    await home.locator('li[data-k="idea"] a').evaluate((e) => e.click()); await page.waitForSelector('.im-page'); await page.goBack(); await home.waitFor(); await page.waitForTimeout(700)
    check(`${T}：首頁看來源按上一頁仍展開、回原位`, (await home.locator('details.cx-more').evaluate((e) => e.open)) && Math.abs((await scr()) - hs0) < 3 && (w > 860 || hs0 > 100), `${hs0} vs ${await scr()}`)
    await home.locator('.cx-all').click()
    const list = page.locator('[data-testid="cx-list"]')
    await list.waitFor(); await page.waitForTimeout(400)
    const box = await page.locator(`[id="${cur}"]`).boundingBox()
    check(`${T}：看全部到那一張`, (await hashOf(page)) === `#ideas/maybe/${cur}` && box.y >= 0 && box.y < h, `${await hashOf(page)} y=${Math.round(box.y)}`)
    check(`${T}：列出 4 張新的、收下 2 與下架 1 收起`, (await list.locator('article:visible').count()) === 6 && /已收下 2 張/.test(await list.innerText()) && /已下架 1 張/.test(await list.innerText()) && /新 4 張/.test(await list.locator('[data-testid="cx-new-count"]').innerText()), await list.locator('.is-head').innerText())
    check(`${T}：只有指到的那張攤開全文`, (await list.locator('.cx-body').count()) === 1 && (await list.locator(`[id="${cur}"] .cx-body`).count()) === 1)
    const expand = async (id) => { const b = list.locator(`[id="${id}"] .is-row`); if ((await b.getAttribute('aria-expanded')) === 'false') await b.click() }
    const off = list.locator('[data-testid="cx-off"]')
    await off.locator('.is-fold-b').click(); await expand(X(7))
    await list.locator(`[id="${X(7)}"] [data-act="accept"]`).click()
    check(`${T}：下架的仍可收下、留在原地`, st.posts.at(-1).itemId === X(7) && st.posts.at(-1).verdict === 'ok' && (await off.locator(`[id="${X(7)}"]`).count()) === 1)
    await list.locator(`[id="${X(7)}"] [data-act="undo"]`).click()
    await off.locator('.is-fold-b').click()
    await expand(X(5))
    check(`${T}：收下且有編號的連到想法`, (await list.locator(`[id="${X(5)}"] .cx-link`).getAttribute('href')) === `#ideas/${I(12)}`)
    await expand(X(1)); await expand(X(2))
    check(`${T}：點開後留在原位、改標剛看過、新的剩 2 張`, (await list.locator('[data-testid="cx-new-count"]').innerText()) === '新 2 張' && /剛看過/.test(await list.locator(`[id="${X(1)}"]`).innerText()) && (await list.locator('[data-testid="cx-rest"]').count()) === 0)
    check(`${T}：題目連知識頁、概念頁給摘錄、心得連心得`, (await list.locator(`[id="${X(1)}"] li[data-k="kb"] a`).getAttribute('href')) === '#knowledge/T20261105-22' && (await list.locator(`[id="${X(2)}"] li[data-k="kb"] details`).count()) === 1 && /^#insight\/INS-/.test(await list.locator(`[id="${X(1)}"] li[data-k="insight"] a`).getAttribute('href')))
    check(`${T}：清單沒有否決／略過／刪除`, !/沒感覺|不要|略過|關閉|否決|刪除|✕/.test(await list.innerText()))
    check(`${T}：清單沒有橫向捲動`, await noH(page))
    await page.screenshot({ path: path.join(SHOTS, `list-${w}.png`) })
    // 跳到來源想法再回來，回到原位、卡片還開著、還在原來那一組
    const srcLink = page.locator(`[id="${X(1)}"] li[data-k="idea"] a`); await srcLink.scrollIntoViewIfNeeded()
    const top0 = await page.locator('.im-page').evaluate((e) => e.scrollTop)
    await srcLink.evaluate((e) => e.click()); await page.waitForSelector('[data-testid="im-idea"]')
    await page.waitForTimeout(150)
    const mb = await page.locator('[data-testid="is-map"]').boundingBox()
    check(`${T}：看來源想法會捲到來龍去脈`, mb.y > -60 && mb.y < h * 0.5, String(Math.round(mb.y)))
    await page.goBack(); await page.waitForTimeout(600)
    const top1 = await page.locator('.im-page').evaluate((e) => e.scrollTop)
    check(`${T}：看來源想法按上一頁回原位、仍攤開`, Math.abs(top1 - top0) < 40 && (await page.locator(`[id="${X(1)}"] .cx-body`).count()) === 1, `${top0} vs ${top1}`)
    // 跳到別頁（心得）再回來：整頁重新掛載，分組、攤開、捲動都要照舊
    const insLink = page.locator(`[id="${X(2)}"] li[data-k="insight"] a`); await insLink.scrollIntoViewIfNeeded()
    const t4 = await page.locator('.im-page').evaluate((e) => e.scrollTop)
    await insLink.evaluate((e) => e.click()); await page.waitForFunction(() => !document.querySelector('.im-page')); await page.goBack(); await list.waitFor(); await page.waitForTimeout(900)
    check(`${T}：跳到心得再回來，仍攤開、沒跑到「之前的」、回原位`, (await page.locator(`[id="${X(2)}"] .cx-body`).count()) === 1 && (await list.locator('[data-testid="cx-rest"]').count()) === 0 && Math.abs((await page.locator('.im-page').evaluate((e) => e.scrollTop)) - t4) < 40, `${t4} vs ${await page.locator('.im-page').evaluate((e) => e.scrollTop)}`)
    // 從下架的卡跳走再回來：仍展開、回原位
    await off.locator('.is-fold-b').click(); await expand(X(7))
    const offLink = page.locator(`[id="${X(7)}"] li[data-k="idea"] a`); await offLink.scrollIntoViewIfNeeded()
    const t2 = await page.locator('.im-page').evaluate((e) => e.scrollTop)
    await offLink.evaluate((e) => e.click()); await page.waitForSelector('[data-testid="im-idea"]'); await page.goBack(); await page.waitForTimeout(600)
    const t3 = await page.locator('.im-page').evaluate((e) => e.scrollTop)
    check(`${T}：從下架的卡跳走再回來，仍展開並回原位`, (await page.locator(`[id="${X(7)}"]`).isVisible()) && Math.abs(t3 - t2) < 40, `${t2} vs ${t3}`)
    // 來源想法後面的虛線框
    await page.evaluate((x) => { location.hash = x }, `#ideas/${I(3)}`); await page.waitForSelector('[data-testid="im-idea"]'); await page.waitForTimeout(300)
    const n = await page.locator('.im-card--maybe').count()
    check(`${T}：來源想法後接虛線框（沒收下的，最多 3）`, n >= 2 && n <= 3, String(n))
    check(`${T}：框線是虛線`, (await page.locator('.im-card--maybe').first().evaluate((e) => getComputedStyle(e).borderTopStyle)) === 'dashed')
    if (w > 860) check(`${T}：虛線框有畫點線`, (await page.locator('[data-testid="im-idea"] .im-wires path[stroke-dasharray="3 5"]').count()) === n)
    await page.locator('.im-stage').screenshot({ path: path.join(SHOTS, `stage-${w}.png`) })
    await page.evaluate((x) => { location.hash = x }, `#ideas/${I(6)}`); await page.waitForFunction((x) => document.querySelector('[data-testid="im-idea"]')?.getAttribute('data-id') === x, I(6)); await page.waitForTimeout(200)
    check(`${T}：沒有後續的想法也接得上虛線框`, (await page.locator('.im-card--maybe').count()) === 1)
    await page.locator('.im-card--maybe button').click(); await page.waitForTimeout(300)
    check(`${T}：點虛線框到那張卡`, (await hashOf(page)) === `#ideas/maybe/${X(6)}`)
    await page.evaluate((x) => { location.hash = x }, `#ideas/${I(7)}`); await page.waitForFunction((x) => document.querySelector('[data-testid="im-idea"]')?.getAttribute('data-id') === x, I(7))
    check(`${T}：下架的不再接虛線框`, (await page.locator('.im-card--maybe').count()) === 0)
    await page.locator('.im-page').evaluate((e) => { e.scrollTop = 0 })
    await page.evaluate((x) => { location.hash = x }, `#ideas/maybe/${X(7)}`); await page.waitForTimeout(400)
    const offBox = await page.locator(`[id="${X(7)}"]`).boundingBox()
    check(`${T}：連到下架的卡會自動展開並捲到`, !!offBox && offBox.y >= 0 && offBox.y < h - 100, `y=${offBox && Math.round(offBox.y)}`)
    await page.evaluate((x) => { location.hash = x }, `#ideas/${I(12)}`); await page.waitForFunction((x) => document.querySelector('[data-testid="im-idea"]')?.getAttribute('data-id') === x, I(12))
    check(`${T}：收下的想法標「你收下的」`, /你收下的/.test(await page.locator('[data-testid="im-idea"]').innerText()))
    check(`${T}：沒有頁面錯誤`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
  for (const [name, opt] of [['404', { code: 404 }], ['500', { code: 500 }], ['空', { cards: [] }]]) {
    const { ctx, page, errors } = await open({ width: 1280, height: 800 }, { ...opt, hash: '#ideas' })
    await page.waitForSelector('[data-testid="idea-map"]'); await page.waitForTimeout(300)
    check(`${name}：想法庫照常、不出現卡片區`, (await page.locator('[data-testid="cx-list"]').count()) === 0 && errors.length === 0)
    await ctx.close()
  }
  // 新卡標記：起點、退標記、下一班
  for (const [w, h] of [[1280, 800], [390, 844]]) {
    const T = `新卡 ${w}`
    const C = [CARD(1, { since: DAY(-3) }), CARD(2, { since: DAY(-3) }), CARD(3), CARD(4), CARD(5, { accepted: true, ideaId: I(12) })]
    const { ctx, page, errors, st } = await open({ width: w, height: h }, { hash: '#ideas', cards: C })
    const list = page.locator('[data-testid="cx-list"]'), count = () => list.locator('[data-testid="cx-new-count"]').allInnerTexts().then((x) => x.join())
    await list.locator('article').first().waitFor()
    check(`${T}：預設一張都不攤開，只列最新一班 2 張，之前的與已收下收起`, (await list.locator('.cx-body').count()) === 0 && (await list.locator('article').count()) === 2 && (await count()) === '新 2 張' && /之前的 2 張/.test(await list.innerText()) && /已收下 1 張/.test(await list.innerText()), await list.innerText())
    const bx = await list.locator('article').last().boundingBox()
    check(`${T}：新卡不用捲就看得到`, bx.y + bx.height < h, String(Math.round(bx.y + bx.height)))
    await list.locator(`[id="${X(3)}"] .is-row`).click()
    await list.locator(`[id="${X(3)}"] .is-row`).click()
    check(`${T}：收回去就是一列`, (await list.locator('.cx-body').count()) === 0 && (await count()) === '新 1 張')
    await list.locator(`[id="${X(4)}"] .is-row`).click(); await list.locator(`[id="${X(4)}"] [data-act="accept"]`).click()
    check(`${T}：收下後留在原位`, (await list.locator('article').count()) === 2 && (await count()) === '' && st.posts.at(-1).itemId === X(4))
    await page.reload(); await list.locator('.is-fold').first().waitFor()
    check(`${T}：下次進頁：看過的到「之前的 3 張」、收下的到「已收下 2 張」`, (await list.locator('article').count()) === 0 && /之前的 3 張/.test(await list.innerText()) && /已收下 2 張/.test(await list.innerText()) && /目前沒有新卡/.test(await list.innerText()), await list.innerText())
    C.push(CARD(8, { since: DAY(0) }), CARD(9, { since: DAY(0) }))
    await page.reload(); await list.locator('article').first().waitFor()
    check(`${T}：下一班的 2 張是新的`, (await count()) === '新 2 張' && (await list.locator('article').count()) === 2)
    await list.locator('[data-testid="cx-seen-all"]').click()
    check(`${T}：都看過了只退標記，卡片都在`, (await count()) === '' && (await list.locator('article').count()) === 2 && st.posts.length === 1)
    await list.locator('.is-tg').click()
    check(`${T}：整段可收合`, (await list.locator('article').count()) === 0)
    await list.locator('.is-tg').click()
    // 搜尋找得到折疊裡的卡，也能點開
    await page.locator('[data-testid="idea-search"]').fill('第 2 張')
    check(`${T}：搜尋找得到折疊裡的卡`, (await page.locator(`[data-testid="is-search"] [id="${X(2)}"]`).count()) === 1)
    await page.locator(`[id="${X(2)}"] .is-row`).click()
    await page.locator(`[id="${X(2)}"] li[data-k="idea"] a`).evaluate((e) => e.click()); await page.waitForSelector('[data-testid="im-idea"]')
    await page.goBack(); await page.locator('[data-testid="is-search"]').waitFor()
    check(`${T}：從搜尋結果跳走再回來，搜尋還在、卡還開著`, (await page.locator('[data-testid="idea-search"]').inputValue()) === '第 2 張' && (await page.locator(`[id="${X(2)}"] .cx-body`).count()) === 1)
    check(`${T}：沒有橫向捲動、沒有頁面錯誤`, (await noH(page)) && errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
  {
    // 首頁標新、展開就退
    const { ctx, page } = await open({ width: 1280, height: 800 }, { cards: [CARD(1), CARD(2, { since: DAY(-9) })] })
    const home = page.locator('[data-testid="cx-home"]'); await home.waitFor()
    check('首頁：新卡標「新」、連結寫新 1', (await home.locator('.cx-tag[data-k="new"]').count()) === 1 && /看全部 2 張・新 1/.test(await home.innerText()))
    await home.locator('summary').first().click(); await page.waitForTimeout(100)
    check('首頁：展開怎麼撞出來的就退標記', (await home.locator('.cx-tag[data-k="new"]').count()) === 0 && !/・新/.test(await home.locator('.cx-all').innerText()))
    await ctx.close()
  }
  {
    // localStorage 壞掉也照常
    const { ctx, page, errors } = await open({ width: 1280, height: 800 }, { hash: '#ideas', initScript: () => { const g = Storage.prototype.getItem, s = Storage.prototype.setItem; Storage.prototype.getItem = function (k) { if (k === 'collide-new') throw new Error('x'); return g.call(this, k) }; Storage.prototype.setItem = function (k, v) { if (k === 'collide-new') throw new Error('x'); return s.call(this, k, v) } } })
    const list = page.locator('[data-testid="cx-list"]'); await list.locator('article').first().waitFor()
    await list.locator('.is-row').first().click()
    check('存不了標記：仍標新、點開仍退、不報錯', /新 4 張/.test(await list.locator('[data-testid="cx-new-count"]').innerText()) && errors.length === 0, await list.locator('.is-head').innerText())
    await ctx.close()
  }
  const { ctx, page, errors } = await open({ width: 1280, height: 800 }, { unlocked: false })
  await page.waitForTimeout(1500)
  check('未解鎖首頁不出現', (await page.locator('[data-testid="cx-home"]').count()) === 0 && errors.length === 0)
  await ctx.close()
} finally {
  await browser.close(); server.close()
}
const bad = results.filter((x) => !x).length
console.log(`\n${results.length - bad}/${results.length} PASS`)
process.exit(bad ? 1 : 0)
