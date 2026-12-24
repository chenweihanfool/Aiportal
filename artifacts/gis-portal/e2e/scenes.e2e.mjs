// 舊頁改成場景之後的操作檢查（6.4.0，手動執行，不在 CI）：每一頁點得到、翻得動、連得過去，沒有立體場景時有文字版。假 API、全虛構資料。
//   BASE_PATH=/ PORT=5000 pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… CHROMIUM_PATH=… CHROMIUM_ARGS="--use-angle=gl-egl --enable-gpu" node artifacts/gis-portal/e2e/scenes.e2e.mjs [只跑哪幾段,用逗號隔開]
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'
const mine = new AsyncLocalStorage() // 每一段自己開的分頁，做完就關，免得越開越慢
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules') + '/')('playwright')
const { responses, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS ?? '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' ').filter(Boolean)] })
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : String(x).slice(0, 300)) }
const open = async (h, o = {}) => { const { w = 1440, hh = 900, geo } = o, c = await b.newContext({ viewport: { width: w, height: hh }, hasTouch: w < 700, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) }), p = await c.newPage(); mine.getStore()?.push(c); p.setDefaultTimeout(8000); p.on('pageerror', (e) => ok(`沒有錯誤 ${h}`, false, e.message))
  if (o.init) await p.addInitScript(o.init)
  if (o.noGl) await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a) } })
  await p.addInitScript(() => localStorage.setItem('portal_unlocked', 'tok')); if (o.init) await p.addInitScript((to) => { const R = Date, off = to - R.now(); window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off) } static now() { return R.now() + off } } }, Date.parse(`${TODAY}T01:00:00Z`)); else await p.clock.setFixedTime(new Date(`${TODAY}T01:00:00Z`))
  await p.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.origin !== BASE) return r.abort(); if (!u.pathname.startsWith('/api/')) return r.continue(); if (o.dead?.includes(u.pathname)) return r.fulfill({ status: 500, body: '{}' }); const x = o.over?.(u) ?? responses[u.pathname] ?? responses[u.pathname + u.search]; return r.fulfill({ status: x === undefined ? 404 : 200, contentType: 'application/json', body: JSON.stringify(x ?? {}) }) })
  await p.goto(`${BASE}/${h}`); await p.locator('.ds-tag, .ds-flat, [data-testid="river-levels"], [data-testid="thing-title"]').first().waitFor({ state: 'attached', timeout: 20000 }); await p.waitForTimeout(1500); return p }
const clean = (x) => x.replace(/\u2060/g, ''), T = (p, id) => p.locator(`[data-testid="${id}"]`).first().innerText().then(clean).catch(() => ''), card = (p) => p.locator('.ds-card, [data-testid="ds-water-sr"]').first().innerText({ timeout: 4000 }).then(clean).catch(() => '')
const pick = async (p, n) => { await p.evaluate((n) => [...document.querySelectorAll('.ds-tag')].find((e) => e.textContent.replace(/\u2060/g, '').includes(n))?.click(), n); await p.waitForTimeout(1300) }
const day = async (p, n) => { await p.locator('#hsk-day').fill(String(n)); await p.waitForTimeout(800) }, tap = async (p, id) => { await p.locator(`[data-testid="${id}"]`).first().click(); await p.waitForTimeout(900) }, word = async (p, t) => { await p.locator('.ds-card, .ds-water-actions').getByText(t, { exact: false }).first().click(); await p.waitForTimeout(1800) }
// 時間軸頁靠近一件事：字寫在海面上（不是浮動卡片），量真正畫出來的字
const checkBriefCard = async (p) => {
  await p.waitForTimeout(700)
  return p.evaluate(() => {
    if (document.querySelector('.ds-card')) return { ok: false, reason: '還有浮動卡片' }
    const w = document.querySelector('.ds-gl')?.__waterWords?.().find((x) => x.kind === 'focus')
    if (!w) return { ok: false, reason: '海面上沒有字' }
    const len = (t) => [...(t || '').replace(/[\u2060\s]/g, '')].length, said = (document.querySelector('[data-testid="ds-water-sr"]')?.textContent || '')
    const total = len(w.title) + len(w.state) + len(w.now), r = w.rect
    const ellipsis = `${w.title}${w.state}${w.now}`.includes('…')
    const oob = r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1
    const ui = [...document.querySelectorAll('[data-ds-text], header, .m-top, .m-bottom-nav')].filter((e) => { const c = getComputedStyle(e); return c.visibility !== 'hidden' && +c.opacity > 0.05 }).map((e) => [e, e.getBoundingClientRect()])
    const hit = ui.find(([, u]) => u.width > 1 && u.height > 1 && Math.min(r.right, u.right) - Math.max(r.left, u.left) > 2 && Math.min(r.bottom, u.bottom) - Math.max(r.top, u.top) > 2)
    const overlap = hit ? hit[0].className || hit[0].tagName : ''
    const same = len(said) === total // 報讀軟體唸的和海面上寫的是同一段
    const ok = w.alpha > 0.9 && w.minFontPx >= 15 && len(w.title) <= 14 && len(w.now) <= 36 && total <= 60 && !ellipsis && !oob && !overlap && same
    return { ok, total, alpha: w.alpha, px: w.minFontPx, ellipsis, oob, overlap, same }
  })
}
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(), f = () => { n++; performance.now() - t0 > 1500 ? r(Math.round(n / 1.5)) : requestAnimationFrame(f) }; f() }))
const geo = { latitude: 25.033, longitude: 121.5434, accuracy: 30 }
const jobs = [
  ['人生觀', async () => { const p = await open('#view/V2'); ok('網址指名的燈塔', /帶人/.test(await card(p))); await tap(p, 'ds-older'); await tap(p, 'ds-older'); ok('轉到下一面', !/現在這樣想/.test(await card(p))); await p.keyboard.press('Escape'); await p.waitForTimeout(900); const n = await T(p, 'life-score'); await day(p, 20); ok('拖回過去燈塔變少', +await T(p, 'life-score') < +n); await day(p, 89); await pick(p, '帶人'); await tap(p, 'ds-older'); await word(p, '跟 HERMES'); ok('跟 HERMES 聊：打開對話、句子先寫好', await p.evaluate(() => [...document.querySelectorAll('textarea,input')].some((e) => /帶人/.test(e.value)))) }],
  ['判準', async () => { const p = await open('#past/principles'); await pick(p, '先保住早上'); ok('石柱', /會議一律排下午/.test(await card(p))); await word(p, '看是哪則心得'); ok('連到心得', /#thing\/insight/.test(p.url()), p.url()); await p.goBack(); await p.waitForTimeout(2500); ok('上一頁回石柱', await p.locator('.ds-tag').count() > 3) }],
  ['思想脈絡', async () => { const p = await open('#thought'); for (const [k, w] of [['habit', '習慣'], ['left', '東西'], ['claim', '傳遞'], ['from', '想法']]) { await tap(p, `ds-view-${k}`); ok(`看法 ${k}`, (await p.locator('.ds-name').innerText()).includes(w)) } await tap(p, 'ds-view-claim'); await pick(p, '做工具是為了'); await tap(p, 'ds-older'); ok('換下一瓶', !/做工具是為了/.test(await T(p, 'ds-now'))) }],
  ['可能的想法', async () => { const p = await open('#ideas/maybe/X-0a1b2c04'); ok('網址指名的燈', /分段環島/.test(await card(p))); await tap(p, 'ds-older'); ok('轉燈紙', /為什麼/.test(await card(p))); await word(p, '看那則心得'); ok('到心得', /#thing\/insight/.test(p.url())) }],
  ['知識', async () => { const p = await open('#knowledge'); console.log('fps 群島', await fps(p)); await pick(p, '測量'); ok('靠近島', /控制點怎麼挑/.test(await card(p))); await word(p, '走進這一題'); ok('進到航線圖', /t-survey-0/.test(p.url())); await p.waitForTimeout(1500); console.log('fps 航線', await fps(p)); await pick(p, '先繞一圈'); await tap(p, 'ds-older'); ok('往下走到第 2 步', /第 2 步/.test(await card(p)), await card(p)); await tap(p, 'ds-newer'); ok('往回走到第 1 步', /第 1 步/.test(await card(p))); await p.keyboard.press('Escape'); await p.waitForTimeout(900); await tap(p, 'ds-chip-care'); ok('只看要避開', /要避開/.test(await T(p, 'life-title'))); await p.goBack(); await p.waitForTimeout(2000); ok('上一頁回群島', /#knowledge$/.test(p.url())) }],
  ['案件', async () => { const p = await open('#dossier'); await tap(p, 'ds-chip-life'); ok('只看生活', /./.test(await T(p, 'life-title'))); await p.keyboard.press('Escape'); await tap(p, 'ds-view-person'); ok('換看人', /人/.test(await p.locator('.ds-name').innerText())); await tap(p, 'ds-view-case'); await pick(p, '圖資系統'); await p.locator('.ds-marks button').nth(3).click(); await p.waitForTimeout(700); ok('點時間軸上的光點換一件', !/定版會議/.test(await T(p, 'ds-now'))); await word(p, '走進這件案子'); ok('進時間之河', /#thing\/case/.test(p.url())) }],
  ['報告', async () => { const p = await open('#reports'); await pick(p, '老街外業'); ok('打開連到報告檔', /r0\.html/.test(await p.locator('.ds-card a').first().getAttribute('href'))); await p.keyboard.press('Escape'); await p.waitForTimeout(800); await tap(p, 'ds-play'); await p.waitForTimeout(800); ok('重播會動', await p.locator('#hsk-day').inputValue() !== '89') }],
  ['倉庫', async () => { const p = await open('#repos'); await pick(p, '外業'); const a = await T(p, 'ds-now'); await tap(p, 'ds-older'); ok('換下一盞', await T(p, 'ds-now') !== a) }],
  ['時間軸', async () => { const p = await open('#graph/timeline'); await p.waitForTimeout(1500); console.log('fps 時間軸', await fps(p)); ok('日進新場景', /60/.test(await T(p, 'life-score')) && await p.locator('.ds-tag').count() >= 4); await p.locator('[data-testid="day-levels"] button', { hasText: '一週' }).click(); await p.waitForTimeout(1600); ok('一日切一週進週海場景', /第 52 週/.test(await p.locator('.ds-name').innerText()) && await p.locator('.ds-tag').count() >= 8) }],
  ['週報', async () => {
    const p = await open('#past/timeline/week')
    ok('週報進入海面場景、無里程碑數字格牆', /第 52 週/.test(await p.locator('.ds-name').innerText()) && await p.locator('[data-testid="ms-card"]').count() === 0 && !(await T(p, 'life-title')).includes('…'))
    await pick(p, '小芳')
    const p1 = await checkBriefCard(p)
    ok('靠近人影第一步（協同觀察）字數<=60且無重疊', p1.ok && /協同觀察/.test(await card(p)), JSON.stringify(p1))
    await tap(p, 'ds-older')
    const p2 = await checkBriefCard(p)
    ok('人影按下一句切換到業務指南', p2.ok && /業務指南/.test(await card(p)), JSON.stringify(p2))
    await p.keyboard.press('Escape'); await p.waitForTimeout(700)
    await p.evaluate(() => [...document.querySelectorAll('.ds-tag')].find((e) => e.textContent.includes('案件・'))?.click()); await p.waitForTimeout(1000)
    const c1 = await checkBriefCard(p)
    ok('靠近案件貨船第一步（進展）字數<=60且無重疊', c1.ok && /進展/.test(await card(p)), JSON.stringify(c1))
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700)
    const c2 = await checkBriefCard(p)
    ok('案件貨船右鍵走到第二步（卡關點）', c2.ok && /卡關點/.test(await card(p)), JSON.stringify(c2))
    await tap(p, 'ds-older')
    const c3 = await checkBriefCard(p)
    ok('案件貨船下一句走到第三步（下一步）', c3.ok && /下一步/.test(await card(p)), JSON.stringify(c3))
    await tap(p, 'ds-read-raw')
    ok('卡片點讀原文展開並微亮該段', await p.locator('[data-testid="day-raw"]').evaluate((e) => e.open) && await p.locator('.ds-raw-hit').count() >= 1)
    await p.keyboard.press('Escape'); await p.waitForTimeout(700)
    await pick(p, '12 月 20 日'); await word(p, '降下去'); ok('從週點某天降進單日場景', /#past\/timeline\/day\/2026-12-20/.test(p.url()) && (await T(p, 'life-score')) === '80', p.url())
  }],
  ['航行', async () => {
    const p = await open('#past/timeline'), focus = () => p.evaluate(() => { const w = document.querySelector('.ds-gl').__waterWords().find((x) => x.kind === 'focus'); return w ? `${w.title}｜${w.now}` : '' }), top = () => p.evaluate(() => document.getElementById('meridian-scroll').scrollTop)
    const total = await p.locator('.ds-chapters button:not(.ds-cruise):not(.ds-raw-go)').evaluateAll((a) => a.reduce((n, x) => n + Number(x.querySelector('i')?.textContent ?? 1), 0)); ok('底部章節列出全部的事', total >= 10, total)
    await p.mouse.move(720, 420); await p.mouse.wheel(0, 100); await p.waitForTimeout(900)
    const first = await focus(); ok('滾一下字自己浮出來、頁面沒被捲走', first !== '' && await top() === 0, first)
    const b = await checkBriefCard(p); ok('航行中的字清楚、不壓到別的', b.ok, JSON.stringify(b))
    const seen = new Set([first]); let n = 1
    for (; n < 60; n++) { await p.mouse.wheel(0, 100); await p.waitForTimeout(720); if (await top() > 0) break; seen.add(await focus()) }
    ok('一路滾到底每件都看到，走完才捲到原文', n < 60 && n >= total && seen.size >= total, `${n} 站 ${seen.size} 句 ${total} 件`)
    await p.evaluate(() => { document.getElementById('meridian-scroll').scrollTop = 0 }); await p.waitForTimeout(500); await p.mouse.wheel(0, -100); await p.waitForTimeout(900); ok('往回滾就退一站', await focus() !== '' && await p.locator('[data-testid="ds-older"]').isEnabled())
    await p.keyboard.press('Escape'); await p.waitForTimeout(600); await p.locator('.ds-chapters button', { hasText: '下一步' }).click(); await p.waitForTimeout(900); ok('點章節直接到那一段', /下一步/.test(await p.locator('.ds-chapters [aria-current]').innerText()))
  }],
  ['月報', async () => {
    const p = await open('#past/timeline/month')
    ok('月報進入場景、主標題無省略號', /2026 年 12 月/.test(await p.locator('.ds-name').innerText()) && !(await T(p, 'life-title')).includes('…'))
    await p.locator('.ds-chapters button', { hasText: '總結' }).click(); await p.waitForTimeout(1500); const e = await checkBriefCard(p); ok('月報水流的盡頭是日蝕總結', e.ok && /總結/.test(await p.locator('.ds-chapters [aria-current]').innerText()), JSON.stringify(e)); await p.keyboard.press('Escape'); await p.waitForTimeout(600)
    await pick(p, '推進'); const b = await checkBriefCard(p); ok('點推進貨船看進度且字數<=60無重疊', b.ok && /第二版/.test(await card(p)), JSON.stringify(b))
  }],
  ['季報', async () => {
    const p = await open('#past/timeline/quarter')
    ok('季報進入場景', /2026 年 Q4/.test(await p.locator('.ds-name').innerText()) && !(await T(p, 'life-title')).includes('…'))
    await pick(p, '建造工具'); const b1 = await checkBriefCard(p); ok('靠近核心矛盾看到走向且無重疊', b1.ok && /2→4→2/.test(await card(p)), JSON.stringify(b1))
    await p.keyboard.press('Escape'); await p.waitForTimeout(600)
    await pick(p, '進步'); const b2 = await checkBriefCard(p); ok('點升起礁島看成長軌跡且無重疊', b2.ok && /家庭回診/.test(await card(p)), JSON.stringify(b2))
  }],
  ['年報', async () => {
    const p = await open('#past/timeline/year')
    ok('年報進入四季海環場景', /2025 年/.test(await p.locator('.ds-name').innerText()) && /定錨與留白/.test(await T(p, 'life-title')), await T(p, 'life-title'))
    await pick(p, '開始認同'); const b = await checkBriefCard(p); ok('靠近身份變化升起礁島且字數<=60無重疊', b.ok && /守住節奏/.test(await card(p)), JSON.stringify(b))
    await p.keyboard.press('Escape'); await p.waitForTimeout(600)
    await tap(p, 'day-raw-toggle'); ok('年報讀原文無數字格牆', /定錨與留白/.test(await T(p, 'day-raw-body')) && await p.locator('[data-testid="ms-card"]').count() === 0)
  }],
  ['日報', async () => {
    const p = await open('#past/timeline')
    ok('預設進最近一天 60 分', (await T(p, 'life-score')) === '60' && !/當日總結/.test(await T(p, 'life-title')), await T(p, 'life-title'))
    ok('讀原文預設收合', await p.locator('[data-testid="day-raw"]').evaluate((e) => !e.open))
    const onSea = (q) => q.evaluate(() => document.querySelector('.ds-gl').__waterWords().filter((w) => w.kind === 'overview' && w.alpha > 0.5).length)
    ok('沒有重播與時間拉桿', await p.locator('[data-testid="ds-play"],#hsk-day').count() === 0)
    await p.waitForTimeout(1500); const nSea = await onSea(p); ok('整天的事一打開就在海上', nSea >= 4 && nSea <= 5, `${nSea}`) // 四件主要的事，外加輪流浮出的一件
    await p.locator('.ds-chapters button', { hasText: '總結' }).click(); await p.waitForTimeout(1500)
    const said = []; for (let i = 0; i < 12; i++) { const c = await checkBriefCard(p); said.push(await card(p)); if (!c.ok) ok(`日蝕第 ${i + 1} 句清楚`, false, JSON.stringify(c)); if (await p.locator('[data-testid="ds-older"]').isDisabled()) break; await tap(p, 'ds-older') }
    ok('日蝕說完總分、五項與靈魂一問', /60 分/.test(said[0]) && ['推進', '決策', '卡點', '覺察', '能量'].every((k) => said.some((x) => x.includes(`${k} `))) && /靈魂一問/.test(said.at(-1)) && /插單/.test(said.join('')), said.join(' / ')); await p.keyboard.press('Escape'); await p.waitForTimeout(700)
    await pick(p, '陽台澆花')
    const db = await checkBriefCard(p)
    ok('靠近時段只顯示一句且字數<=60無重疊', db.ok && /陽台澆花/.test(await card(p)), JSON.stringify(db))
    await p.keyboard.press('Escape'); await p.waitForTimeout(700)
    ok('Esc 先退回整片海', await p.locator('.ds-water-actions').count() === 0 && await p.locator('[data-testid="ds-water-sr"]').count() === 0)
    await tap(p, 'ds-view-mirror')
    ok('翻到水面倒影', /倒影/.test(await p.locator('.ds-name').innerText()))
    await p.locator('.ds-tag').first().click({ force: true }); await p.waitForTimeout(900)
    const mb = await checkBriefCard(p)
    ok('點倒影先看當年不跳走且無重疊', mb.ok && /當年：/.test(await card(p)) && /#past\/timeline/.test(p.url()), JSON.stringify(mb))
    await word(p, '走進'); ok('再按才走進那一天', /#past\/timeline\/day\/2026-12-20/.test(p.url()) && (await T(p, 'life-score')) === '80', `${p.url()} ${await T(p, 'life-score')}`)
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1500)
    ok('鍵盤右鍵航向明天', /2026-12-21/.test(p.url()), p.url())
    await tap(p, 'day-raw-toggle'); ok('讀原文點開看得到全文', /每日精煉洞察|今日評分|推進/.test(await T(p, 'day-raw-body')))
    const m = await open('#past/timeline/day/2026-12-23', { w: 390, hh: 844 })
    ok('手機日報不橫捲', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const flat = await open('#past/timeline/day/2026-12-20', { noGl: true })
    ok('無 WebGL 退回完整文字版', /南郊圖根外業/.test(await T(flat, 'day-flat')) && /80/.test(await T(flat, 'day-flat')))
  }],
  ['舊網址', async () => { const p = await open('#food'); ok('美食進地圖', await p.locator('.ds-tag').count() > 3); await p.goto(`${BASE}/#ideas/all`); await p.waitForTimeout(2000); ok('逐條翻找', /想法，34 則/.test((await p.locator('body').innerText()).replace(/\u2060/g, ''))); await p.goto(`${BASE}/#ideas/w/${new Date(Date.parse(TODAY) - 30 * 864e5).toISOString().slice(0, 10)}`); await p.waitForTimeout(2500); ok('想法庫停在那天', await p.locator('#hsk-day').inputValue() === '59', await p.locator('#hsk-day').inputValue()) }],
  ['手機案件', async () => { const p = await open('#past/dossier', { w: 390, hh: 844 }); ok('不橫向捲動', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await pick(p, '年底盤點'); ok('手機卡片', /清點儀器/.test(await card(p))); console.log('fps 手機', await fps(p)) }],
  ['年度', async () => { const p = await open('#year'); console.log('fps 年度', await fps(p)); ok('年平均', /年平均/.test(await p.locator('.ds-name').innerText())); await pick(p, '5 月'); ok('點月份', /澎湖花火/.test(await card(p)), await card(p)); for (let i = 0; i < 5 && !/^4 月/.test(await card(p)); i++) await tap(p, 'ds-older'); ok('翻完走到上個月', /^4 月/.test(await card(p)), await card(p)); await p.keyboard.press('Escape'); await p.waitForTimeout(800)
    await tap(p, 'ds-chip-fitness'); ok('換一面看', /身體這一年/.test(await T(p, 'life-title'))); await tap(p, 'ds-chip-fitness'); await day(p, 60); ok('拖回三月', await p.evaluate(() => ![...document.querySelectorAll('.ds-tag')].some((e) => /12 月/.test(e.textContent) && Number(getComputedStyle(e).opacity) > 0.2 && getComputedStyle(e).visibility !== 'hidden')) && /3 月/.test(await T(p, 'hsk-out')), await T(p, 'hsk-out')); await tap(p, 'hsk-today'); ok('回今天', /今天/.test(await T(p, 'hsk-out')))
    await tap(p, 'ds-view-2025'); ok('換到去年', /2025/.test(await p.locator('.ds-name').innerText())); ok('說明讀得到哪天以後', /只讀得到/.test(await T(p, 'ds-more')), await T(p, 'ds-more')) }],
  ['年度重播', async () => { const p = await open('#year'); await tap(p, 'ds-play'); await p.waitForTimeout(1500); const a = Number(await p.locator('#hsk-day').inputValue()); await p.waitForTimeout(1500); const c = Number(await p.locator('#hsk-day').inputValue()); ok('走一遍會動', c > a && a < 200, `${a} ${c}`); await p.goto(`${BASE}/#dim/calm`); await p.waitForTimeout(2500); ok('不影響別頁的今天', /今天/.test(await T(p, 'hsk-out')), await T(p, 'hsk-out')) }],
  ['年度日記', async () => { const p = await open('#year/2026'); await pick(p, '6 月'); await word(p, '看那天的日記').catch(() => {}); ok('走到那天日記', /#graph\/timeline\/day\/|#trips/.test(p.url()) || /看這一趟|月初/.test(await card(p)), p.url()) }],
  ['架構', async () => { const p = await open('#architecture'); console.log('fps 架構', await fps(p)); ok('出錯的說出來', /L4 文件出了狀況/.test(await T(p, 'life-title'))); await pick(p, 'L2'); ok('點燈塔', /每天 21:00/.test(await card(p)), await card(p)); await word(p, '送往 L3'); ok('走到下游', /^L3/.test(await card(p)) && /architecture\/L3/.test(p.url()), await card(p)); await tap(p, 'ds-older'); ok('翻到實際做法', /實際做法/.test(await card(p))); await p.keyboard.press('Escape'); await p.waitForTimeout(800); await pick(p, '已經拿掉'); ok('拿掉的說原因', /LightRAG/.test(await card(p))); await p.keyboard.press('Escape'); await p.waitForTimeout(600); await day(p, 2); ok('第三站', /認人/.test(await T(p, 'hsk-out'))); await tap(p, 'ds-play'); await p.waitForTimeout(3000); ok('跟著走', !/認人/.test(await T(p, 'hsk-out')), await T(p, 'hsk-out')) }],
  ['架構網址', async () => { const p = await open('#architecture/vault'); ok('網址指名', /^知識庫/.test(await card(p)), await card(p)) }],
  ['附近', async () => { const p = await open('#food/nearby', { geo }); console.log('fps 附近', await fps(p)); ok('知道位置', /最近/.test(await T(p, 'life-title')) && !/拿不到/.test(await T(p, 'ds-more')), await T(p, 'ds-more')); const n = Number(await T(p, 'life-score')); await day(p, 0); const m = Number(await T(p, 'life-score')); ok('走近變少', m < n && m > 0, `${n} ${m}`); await tap(p, 'hsk-today'); await pick(p, '巷口豆花'); ok('店家卡', /直線 1\d0 m，往東北/.test(await card(p)), await card(p)); ok('有相片', await p.locator('.ds-photo').count() === 1); ok('導航連結', /destination=25.0341,121.5441/.test(await p.locator('.ds-card a').first().getAttribute('href'))); await tap(p, 'ds-older'); ok('再遠一點', !/^巷口豆花/.test(await card(p))); await word(p, '跟 HERMES 說'); ok('先寫好句子', await p.evaluate(() => [...document.querySelectorAll('textarea,input')].some((e) => /今天(又)?去了「/.test(e.value))) ) }],
  ['附近沒位置', async () => { const p = await open('#food/nearby'); ok('退到最常記的一區', /拿不到你的位置，先站在台北 大安/.test(await T(p, 'ds-more')), await T(p, 'ds-more')) }],
  ['手機', async () => { for (const h of ['#year', '#architecture', '#food/nearby']) { const p = await open(h, { w: 390, hh: 844, geo }); ok(`不橫捲 ${h}`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (h === '#year') console.log('fps 手機', await fps(p)); await p.context().close() } }],
  ['畫不出場景', async () => { const c = await b.newContext({ viewport: { width: 1200, height: 800 } }); await c.addInitScript(() => { localStorage.setItem('portal_unlocked', 'tok'); const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a) } }); for (const [h, w] of [['#year', '年回顧'], ['#architecture', '萃取管線'], ['#food/nearby', '美食及旅遊地圖']]) { const p = await c.newPage(); await p.route('**/api/**', (r) => { const u = new URL(r.request().url()), x = responses[u.pathname] ?? responses[u.pathname + u.search]; return r.fulfill({ status: x === undefined ? 404 : 200, contentType: 'application/json', body: JSON.stringify(x ?? {}) }) }); await p.goto(`${BASE}/${h}`); await p.waitForTimeout(3000); ok(`文字版 ${h}`, (await p.locator('body').innerText()).includes(w)) } }],
  ['旅行相片', async () => { const p = await open('#thing/trip/T1'); for (let i = 0; i < 6 && !await p.locator('[data-testid="river-photos"]').count(); i++) await tap(p, 'river-older'); ok('走到那一刻就看得到相片', await p.locator('[data-testid="river-photos"] .fm-thumb img').evaluateAll((l) => l.length === 3 && l.every((e) => e.naturalWidth > 0))); await p.locator('.fm-thumb').first().click(); await p.waitForTimeout(500); const r = await p.locator('.fm-lightbox').boundingBox(); ok('放大是整個畫面', r && r.width >= 1430 && r.height >= 890, JSON.stringify(r)); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); ok('換下一張', /2\/3/.test(await p.locator('.fm-lightbox-cap').innerText())); if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/pics-big.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok('關掉後還在這趟旅行', await p.locator('.fm-lightbox').count() === 0 && /trip\/T1/.test(p.url())); if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/pics.png` }) }],
  ['旅行方向', async () => { const p = await open('#thing/trip/T1'); ok('旅行從最近的一天開始', /12 月 11 日/.test(await T(p, 'river-now')), await T(p, 'river-now')); for (let i = 0; i < 6 && await p.locator('[data-testid="river-older"]:not([disabled])').count(); i++) await tap(p, 'river-older'); ok('更早是往出發那天走', /12 月 10 日/.test(await T(p, 'river-now')), await T(p, 'river-now')) }],
  ['很久以前的日子', async () => { const p = await open('#graph/timeline/day/2026-11-10'); ok('指定很久以前的日期直接進那一天', /11 月 10 日/.test(await p.locator('.ds-name').innerText()), await p.locator('.ds-name').innerText()) }],
  ['文字版時間軸', async () => { const d = new Date(Date.parse(TODAY) - 3 * 864e5).toISOString().slice(0, 10), p = await open(`#graph/timeline/day/${d}`, { noGl: true }); ok('沒有立體場景退回日報文字版', await p.locator('[data-testid="day-flat"]').count() === 1 && /南郊圖根外業/.test(await T(p, 'day-flat')) && await p.locator('[data-testid="ms-card"]').count() === 0)
    await p.locator('[data-testid="day-flat"] .hsk-moves button').nth(1).click(); await p.waitForTimeout(1500); ok('換成週報文字版、無數字格牆', await p.locator('[data-testid="period-flat"]').count() === 1 && /北段測繪/.test(await T(p, 'period-flat')) && await p.locator('[data-testid="ms-card"]').count() === 0)
    const q = await open('#thing/case/圖資系統更新', { dead: ['/api/happiness/history'] }); if (await q.locator('.hsk-tl li > button').count()) { await q.locator('.hsk-tl li > button').first().click(); await q.waitForTimeout(900); ok('其他事情頁的文字版點得開', await q.locator('.hsk-rise').count() === 1 || !/#thing\/case/.test(q.url())) } else ok('其他事情頁的文字版點得開', false, '沒有可點的') }],
  ['文字版玩樂', async () => { const dead = ['/api/happiness/history'], all = (u) => responses[u], trips = all('/api/hermes-trips').trips, places = all('/api/hermes-places').places; let p = await open('#trips', { dead }); await p.locator('[data-testid="trip-card"]').first().waitFor(); const said = clean(await p.locator('[data-testid="travel-flat"]').innerText()); ok('遊記一趟都沒少', trips.every((t) => said.includes(t.name)), trips.filter((t) => !said.includes(t.name)).map((t) => t.name).join())
    if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/flat-trips.png` }); await p.locator('[data-testid="travel-flat"]').getByText('美食地圖').first().click(); await p.waitForTimeout(1500); const eat = clean(await p.locator('[data-testid="travel-flat"]').innerText()); ok('地點一個都沒少', places.filter((x) => x.status !== 'skip').every((x) => eat.includes(x.name)), places.filter((x) => !eat.includes(x.name)).map((x) => x.name).join()); if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/flat-food.png` })
    const n = places[0].name; p = await open(`#dim/travel?map=${encodeURIComponent(n)}`, { dead }); await p.waitForTimeout(1500); ok('指名的地方直接找到', await p.locator('[data-testid="travel-flat"] input').evaluateAll((l, n) => l.some((e) => e.value === n), n)); const q = await open('#past/islands', { dead }); ok('文字版有左右留白', (await q.locator('.m-tense-embed').boundingBox()).x >= 16) }],
  ['直接打開、畫不動', async () => { const trips = responses['/api/hermes-trips'].trips, places = responses['/api/hermes-places'].places
    for (const [h, want] of [['#trips', trips], ['#food', places], ['#present/trips', trips], ['#present/food', places], ['#dim/travel', trips]]) for (const w of h.startsWith('#p') ? [1440] : [1440, 390]) { const p = await open(h, { noGl: true, w, hh: w < 700 ? 844 : 900 }); await p.locator('[data-testid="travel-flat"]').waitFor(); await p.waitForTimeout(900); const said = clean(await p.locator('[data-testid="travel-flat"]').innerText()); ok(`沒有 WebGL2 直接開 ${h}（${w}）一筆都沒少`, want.every((x) => said.includes(x.name)), want.filter((x) => !said.includes(x.name)).map((x) => x.name).join()) }
    const s = await open('#trips'); ok('有立體場景時不混進文字版', await s.locator('[data-testid="travel-flat"]').count() === 0) }],
  ['慢機器', async () => { const lag = (ms, until) => `{ let at = -1, d = 0; const P = WebGL2RenderingContext.prototype, o = P.drawArrays; P.drawArrays = function (...a) { if (a[0] === 4) d++; return o.apply(this, a) }; window.__per = []; const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => r((t) => { if (t !== at) { at = t; window.__per.push(d); d = 0; if (performance.now() < ${until}) { const e = performance.now() + ${ms}; while (performance.now() < e); } } f(t) }) }`
    const a = await open('#dim/travel', { init: lag(160, 1e9) }); await a.locator('.ds-flat').waitFor({ timeout: 25000 }).catch(() => {}); ok('很慢的機器自動換成文字版', await a.locator('.ds-flat').count() === 1 && await a.locator('[data-testid="travel-flat"]').count() === 1); await a.close()
    const p = await open('#dim/travel', { init: lag(45, 7000) }); await p.waitForTimeout(8000); await p.evaluate(() => { window.__per = [] }); await p.waitForTimeout(1500); const n = await p.evaluate(() => Math.max(...window.__per)); ok('短暫變慢之後，每個畫面仍只畫一次', n === 1, n) }],
  ['省電模式', async () => { for (const [h, w] of [['#dim/travel', 1440], ['#dim/calm', 390], ['#dim/fitness', 1440], ['#ideas', 390], ['#past/islands', 1440], ['#repos', 1440], ['#year', 390], ['#past/views', 1440]]) { const p = await open(h, { w, hh: w < 700 ? 844 : 900, init: "localStorage.setItem('horizon-power', 'save')" }); await p.waitForFunction(() => [...document.querySelectorAll('.ds-tag')].some((e) => +getComputedStyle(e).opacity > 0.3), null, { timeout: 8000 }).catch(() => {}); ok(`省電時 ${h}（${w}）照樣看得到`, await p.locator('.ds-tag').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); return +getComputedStyle(e).opacity > 0.3 && r.x > 0 && r.y > 0 && r.y < innerHeight }).length) > 1); if (process.env.OUT && h === '#past/islands') await p.screenshot({ path: `${process.env.OUT}/save.png` }) } }],
  ['矮螢幕', async () => { for (const [h, n] of [['#repos', '外業'], ['#past/islands', null], ['#dim/mind', '時間節奏']]) { const p = await open(h, { w: 1280, hh: 600 }); if (n) await pick(p, n); else { await p.evaluate(() => document.querySelector('.ds-tag')?.click()); await p.waitForTimeout(1300) } if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/low-${h.replace(/\W/g, '')}.png` })
    const r = await p.evaluate(() => { const c = document.querySelector('.ds-card'); if (!c) return ['沒有卡片']; return [...c.querySelectorAll('button:not(:disabled),a')].filter((e) => { e.scrollIntoView({ block: 'nearest' }); const q = e.getBoundingClientRect(), t = document.elementFromPoint(q.x + Math.min(20, q.width / 2), q.y + q.height / 2); return !(t === e || e.contains(t)) }).map((e) => e.textContent) }); ok(`1280×600 ${h} 卡片上每顆都按得到`, r.length === 0, r.join('、')) } }],
  ['週報圖表', async () => { const p = await open('#past/timeline/week'); ok('週報已改為海面場景並移除舊圖表里程碑面板', await p.locator('.ds-tag').count() >= 8 && await p.locator('[data-testid="ms-card"]').count() === 0 && await p.locator('[data-testid="river-charts"]').count() === 0); await tap(p, 'day-raw-toggle'); ok('週報讀原文完整且無舊面板', /人事協同/.test(await T(p, 'day-raw-body')) && await p.locator('[data-testid="ms-card"]').count() === 0) }],
]
// 一次四頁，畫面多時才不會彼此拖慢
const want = process.argv[2]?.split(','), queue = jobs.filter(([n]) => !want || want.includes(n))
await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = queue.shift());) { const l = []; try { await mine.run(l, j[1]) } catch (e) { ok(j[0], false, e) } for (const c of l) await c.close().catch(() => {}) } }))
console.log(bad ? `\n失敗 ${bad}` : '\n全部通過'); await b.close(); server.close(); process.exit(bad ? 1 : 0)
