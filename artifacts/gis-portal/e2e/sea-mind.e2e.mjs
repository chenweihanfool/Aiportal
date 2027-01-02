// 一片海第三批（7.4.0）：念頭（心得星空、判準、人生觀、橋與拉扯、想法海、可能的想法、反覆回來、怎麼想的、推播、明日報告），用後端格式的虛構資料走一遍。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-mind.e2e.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules').replace(/\/?$/, '/'))('playwright')
const { responses, at, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')

const stop = (id, name, i, extra = {}) => ({ id, name, kind: 'step', x: 10 + i * 30, y: 0, ...extra })
const isle = (id, name, x, y) => ({
  id, name, area: 'work', x, y, last: TODAY, cases: [`${name}虛構案`], topics: [], shelf: [],
  route: { stops: [stop('in', '收件', 0), stop('out', '結案', 1, { kind: 'end' })], edges: [['in', 'out', '']] },
})
const H = [isle('aa', '甲業務', 47, 47), isle('bb', '乙業務', 65, 60)]
const SEA = {
  generatedAt: `${TODAY}T00:00:00Z`, today: TODAY, harbours: H, links: [['aa', 'bb']], visits: { 'aa/in': 2 },
  voyages: H.map((h) => ({ name: h.cases[0], harbour: h.id, also: [], events: 1, ref: 0, undated: 0, from: at(5), to: at(1), at: 'out', legs: [{ stop: 'out', items: [{ d: at(1), t: '虛構紀錄' }] }] })),
  stars: [{ id: 't-survey-0', t: '控制點怎麼挑', n: 5, u: TODAY, w: '', one: '先繞一圈看天空與地面', judge: [], h: 'aa' }],
  reefs: [], birds: [{ id: at(-3), t: '交成果', src: at(2) }],
  days: Array.from({ length: 10 }, (_, i) => ({ id: at(i + 1), t: `第 ${i + 1} 天去散步`, full: `第 ${i + 1} 天去散步。`, ph: [`第 ${i + 1} 天去散步`] })),
  weeks: [], months: [], people: [{ id: '阿明', t: '阿明', n: 3, last: at(4), ev: [{ d: at(4), t: '一起吃飯' }] }], goals: [],
}

const data = structuredClone(responses)
const firstInsId = data['/api/insights'].insights[0].id
data['/api/feed/idea-ties'] = { available: true, payload: { generatedAt: `${TODAY}T00:00:00Z`, ideas: [{ id: 'IDEA-0001', at: '09:10', from: '整理照片時一直重複改檔名', quote: '又把同一批檔名改了三次', said: '', to: [{ stop: 'aa/in', why: '收件時不用再改檔名' }], ins: [{ id: firstInsId, why: '都在說重複的事交給機器', t: data['/api/insights'].insights[0].text, d: at(9) }] }] } }
const INS = [...data['/api/insights'].insights].sort((a, b) => b.date.localeCompare(a.date)), NEW = INS[0], OLD = INS.find((x) => x.date < NEW.date), LONE = INS.find((x) => x !== NEW && x !== OLD)
data['/api/feed/insight-ties'] = { available: true, payload: { generatedAt: `${TODAY}T00:00:00Z`, ties: [{ id: NEW.id, to: [{ id: OLD.id, k: '改變了', how: '從照清單到看當天', why: '以前先列清單；這次看當天。' }] }] } }
data['/api/insights'].insights.forEach((x, i) => { x.evidence = `虛構原文第 ${i + 1} 段` })
// 讓最新一則心得的內文夠長，確保說明欄確實超出可捲動
NEW.evidence = Array.from({ length: 16 }, (_, i) => `虛構原文第 ${i + 1} 段：這是一段用來確認說明欄超出視窗高度、可以上下捲動且到頂到底不換項目的虛構長內文。`).join('\n\n')

const V2 = data['/api/feed/insight-views'].payload.faces.find((f) => f.id === 'V2')
data['/api/insights/views/verdicts'] = { verdicts: [{ id: 1, faceId: 'V2', proposalId: V2.proposal.id, verdict: 'yes' }] }

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS ?? '--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist').split(' ')],
})

let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `　${more}`}`) }
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }

const SAID = [{ event: 'message.delta', delta: '記下了，' }, { event: 'run.completed', output: '記下了，會寫進今天的日記。' }].map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') // HERMES 的假回話
const talks = (p) => p.posts.filter((x) => x.startsWith('/api/hermes-chat/messages ')).map((x) => JSON.parse(x.slice(x.indexOf(' ') + 1)).message)
// 同時最多開 4 頁：開太多畫面會慢到等不及，測試就時好時壞
let slots = 4
const queue = []
const take = () => (slots > 0 ? (slots--, Promise.resolve()) : new Promise((r) => queue.push(r)))
const give = () => { const n = queue.shift(); if (n) n(); else slots++ }

async function open(hash, { view = DESK, nogl = false, sea = true, voted = true, late = 0, noReport = false, chat = true } = {}) {
  await take()
  const ctx = await browser.newContext(view)
  ctx.on('close', give)
  const page = await ctx.newPage()
  page.errors = []
  page.posts = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.addInitScript((g) => {
    localStorage.setItem('portal_unlocked', 'pw')
    if (g) {
      const c = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : c.call(this, k, ...a) }
    }
  }, nogl)
  await page.route('**/api/**', async (r) => {
    const req = r.request()
    const u = new URL(req.url())
    if (req.method() === 'POST') page.posts.push(`${u.pathname} ${req.postData()}`)
    if (req.method() === 'POST' && u.pathname === '/api/hermes-chat/messages') { if (chat === 'slow') await new Promise((ok) => setTimeout(ok, 2500)); return chat ? r.fulfill({ json: { runId: 'r1', sessionId: 's', isNew: false } }) : r.fulfill({ status: 500, json: { message: '虛構的沒有回應' } }) }
    if (u.pathname === '/api/hermes-chat/runs/r1/events') return r.fulfill({ contentType: 'text/event-stream', body: SAID })
    if (!voted && req.method() === 'GET' && u.pathname === '/api/insights/views/verdicts') return r.fulfill({ json: { verdicts: [] } })
    if (req.method() === 'POST' && /verdicts$/.test(u.pathname)) return r.fulfill({ status: 201, json: { ok: true } })
    if (u.pathname === '/api/feed/sea-world' && !sea) return r.fulfill({ status: 404, json: {} })
    if (u.pathname === '/api/feed/sea-world') return r.fulfill({ json: { available: true, payload: SEA } })
    if (noReport && u.pathname === '/api/feed/hermes-reports') return r.fulfill({ status: 404, json: {} })
    if (late && /gantt|calendar-today|tasks-done/.test(u.pathname)) await new Promise((ok) => setTimeout(ok, late))
    const body = data[u.pathname + u.search] ?? data[u.pathname]
    return body === undefined ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: body })
  })
  await page.goto(`${BASE}/${hash}`)
  return page
}

const ready = async (p) => {
  await p.waitForSelector('[data-testid=sea-world][data-ready]', { timeout: 20000 })
  await p.waitForFunction(() => window.__chart && !window.__chart.flying(), null, { timeout: 15000 })
  await p.waitForTimeout(900)
}
const text = (p) => p.locator('.sea-root').innerText()
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) }

// 1. 心得星空：進心得、點判準、換分頁、篩選網址、離開回來回到全部、上一頁正確
const testHeart = async () => {
  const p = await open('#sea/heart')
  await ready(p)
  await shot(p, 'heart-all')
  check('進心得：在 heart', (await p.evaluate(() => __chart.state().place)) === 'heart')

  // 從新到舊（7.14.0）：最新與多新、接著哪一則、往回走、沒關聯照實說、舊網址
  check('心得：寫出最新是哪天、最近三十天幾件', /最新：.+想通 \d+ 件・最近三十天 \d+ 件/.test(await p.locator('body').innerText()))
  const ghosts = () => p.evaluate(() => { const S = new Set(); for (let x = 4; x < innerWidth; x += 9) for (let y = 60; y < innerHeight - 70; y += 9) { const id = __chart.cargoAt(x, y); if (/^[VP]\d+$/.test(id || '')) S.add(id) } return [...S] })
  check('心得：沒畫出來的判準、人生觀點不到', (await ghosts()).length === 0, (await ghosts()).join())
  await p.evaluate(() => { location.hash = '#sea/heart/faces' }); await p.waitForTimeout(1200); check('心得：人生觀那一面點得到判準、人生觀', (await ghosts()).length > 2, (await ghosts()).join())
  await p.evaluate(() => { location.hash = '#sea/heart' }); await p.waitForTimeout(1200)
  const box = p.locator('input[type=search], input[placeholder^="搜尋"]').first(), said = () => p.evaluate((id) => __chart.things().filter((t) => t.key.includes(id)).map((t) => t.text).join('|'), NEW.id)
  await box.fill(NEW.text.slice(0, 5)); await p.waitForTimeout(2500); await shot(p, 'heart-search'); check('心得：搜尋時找到的那則字還在', (await said()).includes(NEW.text.slice(0, 5)), await said())
  const deep = INS.at(-1); await box.fill(deep.text.slice(0, 6)); await p.waitForTimeout(2500); check('心得：搜尋很久以前的那則，字也看得到', (await p.evaluate((id) => __chart.things().filter((t) => t.key.includes(id)).map((t) => t.text).join('|'), deep.id)).includes(deep.text.slice(0, 5)))
  await box.fill(''); await p.waitForTimeout(600)
  const note = p.locator('#thing-note'), visit = async (h) => { await p.evaluate((x) => { location.hash = x }, h); await p.waitForTimeout(1200) }
  await visit(`#sea/heart/${NEW.id}`); await shot(p, 'heart-new')
  check('心得：看得到接著以前的哪一則、怎麼變', /接著以前的[\s\S]*改變了：從照清單到看當天[\s\S]*以前先列清單；這次看當天/.test(await note.innerText()), await note.innerText())
  await p.locator('.tn-tied').first().click(); await p.waitForTimeout(1200)
  check('心得：點以前那則會過去，也看得到後來又想到', p.url().endsWith(OLD.id) && /後來又想到[\s\S]*從照清單到看當天/.test(await note.innerText()), p.url())
  await visit(`#sea/heart/${NEW.id}`); await p.locator('.tn-nav button', { hasText: '後一個' }).click(); await p.waitForTimeout(900)
  const day = p.url().match(/INS-(\d{4}-\d\d-\d\d)/)?.[1]
  check('心得：後一個是更早的', !!day && day <= NEW.date && !p.url().endsWith(NEW.id), p.url())
  await visit(`#sea/heart/${LONE.id}`); check('心得：沒關聯的照實說', /還沒找到跟以前哪一則有關/.test(await note.innerText()), await note.innerText())
  await visit('#sea/heart/new'); check('心得：舊網址「最近的」回到從新到舊', (await p.locator('#mind-bars [aria-current=true]').innerText()) === '從新到舊')

  // 點判準 P1 與換分頁
  await p.evaluate(() => { location.hash = '#sea/heart/P1' })
  await p.waitForTimeout(1000)
  const p1Text = await text(p)
  check('點判準 P1：看得到判準內容', /先保住早上/.test(p1Text) && /會議一律排下午/.test(p1Text), p1Text.slice(0, 200))
  const tabs = p.locator('#thing-note .tn-tabs button')
  const tabCount = await tabs.count()
  check('判準有多個分頁可切換', tabCount >= 2, `tabs=${tabCount}`)
  if (tabCount >= 2) {
    await tabs.nth(1).click()
    await p.waitForTimeout(250)
    check('換分頁生效', (await tabs.nth(1).getAttribute('aria-current')) === 'true')
  }

  // 心得篩選列：網址跟著變，不多疊上一頁
  await p.locator('#mind-bars button', { hasText: '連得起來' }).click()
  await p.waitForTimeout(400)
  check('心得篩選網址變 #sea/heart/bridge', p.url().endsWith('#sea/heart/bridge'), p.url())
  await p.locator('#mind-bars button', { hasText: '互相拉扯' }).click()
  await p.waitForTimeout(400)
  check('心得篩選網址變 #sea/heart/pull', p.url().endsWith('#sea/heart/pull'), p.url())

  // 離開心得去想法，再回心得應回到「全部」
  await p.locator('#places button[data-place=ideas]').click()
  await p.waitForTimeout(1000)
  check('切到想法成功', p.url().endsWith('#sea/ideas'), p.url())
  await p.goBack()
  await p.waitForTimeout(1000)
  check('上一頁回到 #sea/heart/pull', p.url().endsWith('#sea/heart/pull'), p.url())
  await p.locator('#places button[data-place=ideas]').click()
  await p.waitForTimeout(800)
  await p.locator('#places button[data-place=heart]').click()
  await p.waitForTimeout(800)
  check('離開再回來回到全部', p.url().endsWith('#sea/heart') && (await p.locator('#mind-bars button[data-filter=all]').getAttribute('aria-current')) === 'true', p.url())

  // 人生觀提案頁 + 按鈕操作
  await p.evaluate(() => { location.hash = '#sea/heart/V2' })
  await p.waitForTimeout(1000)
  const propTab = p.locator('#thing-note .tn-tabs button', { hasText: '有新的說法' })
  if (await propTab.count()) {
    await propTab.click()
    await p.waitForTimeout(250)
    const v2Text = await text(p)
    check('人生觀提案頁顯示新說法', /只在他開口時才幫/.test(v2Text))
  }

  check('心得流程 pageerror 為 0', p.errors.length === 0, p.errors.join('|'))
  await p.context().close()
}

// 1b. 想法之海：還沒實現的在水上、擱著的在水裡、做成的在天上；舊網址都到同一片海；沒送成時燈不動
const testIdeaSea = async () => {
  const p = await open('#sea/ideas/shelf', { chat: false }); await ready(p)
  check('舊的「先擱著的」網址到想法之海', p.url().endsWith('#sea/ideas'), p.url())
  const tabs = await p.locator('#mind-bars button').allInnerTexts()
  check('頁籤只剩四個，擱著的和做成的不另外分頁', tabs.length === 4 && !tabs.some((x) => /擱著/.test(x)), tabs.join())
  const sub = await text(p), n = /水上 (\d+) 盞還沒實現，水裡 (\d+) 盞先擱著，天上 (\d+) 盞做成了/.exec(sub)
  check('說得出三個地方各有幾盞', !!n && +n[1] > 0, sub.slice(0, 200))
  const Q = p.locator('#idea-quick'), first = await Q.innerText(), btn = Q.locator('button', { hasText: '做完了' })
  check('最前面那盞旁邊直接有狀態字', (await btn.count()) === 1, first)
  await btn.click(); await Q.locator('button', { hasText: '送出' }).click(); await Q.locator('button', { hasText: '再送一次' }).waitFor({ timeout: 6000 }).catch(() => {}); await p.waitForTimeout(1500)
  const after = await text(p), m = /天上 (\d+) 盞/.exec(after)
  check('沒送成：說得出原因、內容留著、燈沒有升天', /沒有送出去/.test(await Q.innerText()) && /已完成/.test(await Q.locator('textarea').inputValue()) && m?.[1] === n?.[3], await Q.innerText()); await shot(p, 'idea-sea-fail')
  await Q.locator('button', { hasText: '不送了' }).click(); await btn.click(); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  check('點完狀態字馬上按 Esc：只收起輸入框，不離開想法之海', p.url().endsWith('#sea/ideas') && (await Q.locator('textarea').count()) === 0 && (await btn.count()) === 1, p.url())
  await p.evaluate(() => { location.hash = '#sea/ideas/every' }); await p.waitForTimeout(700)
  check('舊的「全部想法」網址到想法之海', p.url().endsWith('#sea/ideas'), p.url())
  check('想法之海 pageerror 為 0', p.errors.length === 0, p.errors.join('|')); await p.context().close()
}

// 1c. 等 A 回話時在 B 打字：不能被拆掉；滑過天上的燈也不換走
const testIdeaTyping = async () => {
  const p = await open('#sea/ideas', { chat: 'slow' }); await ready(p)
  const Q = p.locator('#idea-quick'), sky = async () => +(/天上 (\d+) 盞/.exec(await text(p))?.[1] ?? -1), had = await sky()
  const back = p.waitForResponse((x) => x.url().endsWith('/runs/r1/events'), { timeout: 12000 }).catch(() => {})
  await Q.locator('button', { hasText: '做完了' }).click(); await Q.locator('button', { hasText: '送出' }).click(); await p.waitForTimeout(150)
  await p.mouse.move(900, 420); await p.mouse.wheel(0, -140); await p.waitForTimeout(900)
  const to = Q.locator('button', { hasText: '先擱著' }); if (!(await to.count())) { await p.mouse.wheel(0, 140); await p.waitForTimeout(900) }
  check('A 送出後走到 B', (await to.count()) === 1, await Q.innerText()); await to.click()
  const ta = Q.locator('textarea'); await ta.click(); await p.keyboard.press('End'); await p.keyboard.type('先寫一半'); await ta.evaluate((n) => { n.dataset.mine = '1' })
  for (let x = 420; x < 1200; x += 60) { await p.mouse.move(x, 130); await p.waitForTimeout(40) }
  await back; await p.waitForTimeout(1500)
  const left = await p.evaluate(() => { const a = document.activeElement; return a?.dataset.mine === '1' && /先寫一半/.test(a.value) })
  check('A 回話、滑過天上的燈，B 正在打的字和游標都還在', left, await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)))
  check('回話了但日記還沒寫：畫面上的數字不自己改', (await sky()) === had, `${had} → ${await sky()}`); check('只送了 A 那一句', talks(p).length === 1, talks(p).join())
  check('打字中 pageerror 為 0', p.errors.length === 0, p.errors.join('|')); await p.context().close()
}
// 1d. 手機：想法打開後，輸入框和按鈕都在畫面裡
const testIdeaPhone = async () => {
  for (const [w, h] of [[390, 844], [360, 640]]) {
    const p = await open('#sea/ideas/IDEA-0001', { chat: false, view: { viewport: { width: w, height: h }, hasTouch: true, isMobile: true } }); await ready(p)
    const say = p.locator('#thing-note .idea-say'), fits = async () => { await p.waitForTimeout(300); const b = await say.boundingBox(), n = await p.locator('#mind-bars').boundingBox(); return [!!b && b.y > 60 && b.y + b.height <= Math.min(h, n?.y ?? h) + 1, JSON.stringify([b, n])] }
    await say.locator('button', { hasText: '做完了' }).tap(); let [ok, why] = await fits(); check(`手機 ${w}x${h}：輸入框和「送出」都在畫面裡`, ok, why); await shot(p, `idea-say-${w}`)
    await say.locator('button', { hasText: '送出' }).tap(); await say.locator('button', { hasText: '再送一次' }).waitFor({ timeout: 6000 }).catch(() => {}); [ok, why] = await fits(); check(`手機 ${w}x${h}：沒送成時按鈕也在畫面裡`, ok, why); await shot(p, `idea-fail-${w}`)
    await p.context().close()
  }
}

// 2. 想法海：想法→心得、篩選網址、可能的想法（含 kb）、推播與明日報告
const testIdeasAndToday = async () => {
  const p = await open('#sea/ideas')
  await ready(p)
  await shot(p, 'ideas-all')

  // 篩選網址
  for (const [label, slug] of [['可能的', 'maybe'], ['反覆回來', 'back'], ['怎麼想的', 'how']]) {
    await p.locator('#mind-bars button', { hasText: label }).click()
    await p.waitForTimeout(300)
    check(`想法篩選「${label}」→ #sea/ideas/${slug}`, p.url().endsWith(`#sea/ideas/${slug}`), p.url())
  }

  // 可能的想法：kb 顯示於「為什麼會想到」
  await p.evaluate(() => { location.hash = '#sea/ideas/X-0a1b2c01' })
  await p.waitForTimeout(1000)
  const whyTab = p.locator('#thing-note .tn-tabs button', { hasText: '為什麼會想到' })
  if (await whyTab.count()) {
    await whyTab.click()
    await p.waitForTimeout(250)
    const mbText = await text(p)
    check('可能的想法「為什麼會想到」列出知識庫與摘錄', /家庭相簿怎麼做/.test(mbText) && /挑五張印出來/.test(mbText), mbText.slice(0, 260))
  }

  // 想法 → 心得
  await p.evaluate(() => { location.hash = '#sea/ideas/IDEA-0001' })
  await p.waitForTimeout(1000)
  await p.waitForFunction(() => ['~0', '~2s', '~3s'].every((k) => __chart.things().some((t) => t.key === 'ideas/IDEA-0001' + k)), null, { timeout: 9000 }).catch(() => {})
  const branch = await p.evaluate(() => __chart.things().filter((t) => t.key.startsWith('ideas/IDEA-0001~')).map((t) => t.text).join('｜'))
  check('想法打開：看得到從哪來、會用在業務哪一步、有關的心得', /整理照片時一直重複改檔名/.test(branch) && /甲業務・收件/.test(branch) && /收件時不用再改檔名/.test(branch) && /都在說重複的事/.test(branch), branch)
  const say = p.locator('#thing-note .idea-say'), doneBtn = say.locator('button', { hasText: '做完了' })
  check('想法打開：看得到狀態字，「做完了」點得到', (await doneBtn.count()) === 1)
  if (await doneBtn.count()) {
    await doneBtn.click(); await p.waitForTimeout(200)
    const draft = await say.locator('textarea').inputValue()
    check('點「做完了」：輸入框填好給 HERMES 的話，還沒送出', /^💡✅ IDEA-0001「.+」已完成\n（請照想法庫格式寫進今天的日記）$/.test(draft) && talks(p).length === 0, `${draft} ${talks(p).length}`)
    await shot(p, 'idea-say')
    await say.locator('button', { hasText: '不送了' }).click(); await p.waitForTimeout(150)
    check('按「不送了」回到狀態字，什麼都沒送', (await doneBtn.count()) === 1 && talks(p).length === 0)
    await doneBtn.click(); await say.locator('textarea').fill(`${draft}\n謝謝`); await say.locator('button', { hasText: '送出' }).click()
    await p.waitForFunction(() => /HERMES：/.test(document.querySelector('#thing-note .idea-say')?.textContent || ''), null, { timeout: 6000 }).catch(() => {})
    check('按送出才送、照改過的內容送一次，回話寫在旁邊，人還留在這個想法', talks(p).length === 1 && talks(p)[0] === `${draft}\n謝謝` && /記下了/.test(await say.innerText()) && p.url().endsWith('#sea/ideas/IDEA-0001'), `${JSON.stringify(talks(p))} ${await say.innerText()}`)
  }
  const toInsBtn = p.locator('#thing-note .tn-links button', { hasText: '讓你想通：' })
  check('想法有「讓你想通」連到心得', (await toInsBtn.count()) >= 1)
  if (await toInsBtn.count()) {
    await toInsBtn.first().click()
    await p.waitForTimeout(1000)
    check('點「讓你想通」跳進心得星空', /#sea\/heart\//.test(p.url()) && (await p.evaluate(() => __chart.state().place)) === 'heart', p.url())
  }

  // 今天：推播
  await p.evaluate(() => { location.hash = '#' })
  await p.waitForTimeout(1000)
  await shot(p, 'today-nudges')
  await p.waitForFunction(() => __chart.things().some((t) => /現在用得上/.test(t.text)), null, { timeout: 10000 }).catch(() => {})
  const todayThings = await p.evaluate(() => __chart.things().map((t) => t.text))
  check('今天海面看得到推播', todayThings.some((x) => /現在用得上/.test(x)), todayThings.join('、'))

  // 往前：明日報告
  await p.evaluate(() => { location.hash = '#sea/ahead/report' })
  await p.waitForTimeout(1000)
  await shot(p, 'ahead-report')
  const repText = await text(p)
  check('明日報告顯示內容', /明日報告/.test(repText) && /整理欄位對照表/.test(repText), repText.slice(0, 220))

  check('想法／推播／明日報告 pageerror 為 0', p.errors.length === 0, p.errors.join('|'))
  await p.context().close()
}

// 2b. 舊頁搬來的內容與判斷按鈕：送出去的要跟按的一樣，收回也要真的送
const testActs = async () => {
  const p = await open(`#sea/heart/${firstInsId}`)
  await ready(p)
  const note = p.locator('#thing-note'), go = async (h) => { await p.evaluate((x) => { location.hash = x }, h); await p.waitForTimeout(300); await p.waitForFunction(() => !window.__chart.flying(), null, { timeout: 10000 }); await p.waitForTimeout(300) }
  check('心得帶得出依據原文', /虛構原文第 \d+ 段/.test(await note.innerText()), await note.innerText())
  await go('#sea/ideas/X-0a1b2c01')
  await note.locator('.tn-act button', { hasText: '可以做' }).click()
  await p.waitForTimeout(200)
  check('可能的想法：收下送出 ok', /"itemId":"X-0a1b2c01","verdict":"ok"/.test(p.posts.at(-1) ?? ''), p.posts.join('|'))
  await note.locator('.tn-act button', { hasText: '收回' }).click()
  await p.waitForTimeout(200)
  check('可能的想法：收回送出 undo，按鈕回來', /"verdict":"undo"/.test(p.posts.at(-1) ?? '') && (await note.locator('.tn-act button', { hasText: '可以做' }).count()) === 1, p.posts.join('|'))
  await go('#sea/ideas/IDEA-0001')
  await note.locator('.tn-tabs button', { hasText: '相近的想法' }).click()
  check('想法看得到相近的想法', /少看手機，早上就起得來/.test(await note.innerText()), await note.innerText())
  await go('#sea/ideas/how')
  await shot(p, 'ideas-how')
  await p.waitForFunction(() => __chart.things().some((t) => t.text === '想傳遞的'), null, { timeout: 10000 }).catch(() => {})
  const how = await p.evaluate(() => __chart.things().filter((t) => /^ideas\/how-/.test(t.key)).map((t) => [t.key, t.text]))
  for (const n of ['哪些會做成', '留給別人的', '想傳遞的']) check(`怎麼想的有「${n}」`, how.some((x) => x[1] === n), JSON.stringify(how))
  await go(`#sea/${how.find((x) => x[1] === '想傳遞的')?.[0]}`)
  await shot(p, 'ideas-claims')
  await note.locator('.tn-act button', { hasText: '收下' }).first().click()
  await p.waitForTimeout(200)
  check('想傳遞的話：收下送出 yes', /claims\/verdicts .*"verdict":"yes"/.test(p.posts.at(-1) ?? ''), p.posts.join('|'))
  await go(`#sea/${how.find((x) => x[1] === '哪些會做成')?.[0]}`)
  await shot(p, 'ideas-stats')
  check('落地統計有內容', /中位數/.test(await note.innerText()), await note.innerText())
  // 提案：上次判過的要顯示結果，不能變回可以再按一次
  await go('#sea/heart/V2')
  await note.locator('.tn-tabs button', { hasText: '有新的說法' }).click()
  check('判過的提案重開還是判過', (await note.locator('.tn-act-done').count()) === 1 && (await note.locator('.tn-act button').count()) === 0, await note.innerText())
  check('舊頁內容流程 pageerror 為 0', p.errors.length === 0, p.errors.join('|'))
  await p.context().close()
}

// 2d. 沒判過的提案；有明日報告時，直接開任務網址要到得了那一件
const testProposalAndTask = async () => {
  const p = await open('#sea/heart/V2', { voted: false })
  await ready(p)
  const note = p.locator('#thing-note')
  await note.locator('.tn-tabs button', { hasText: '有新的說法' }).click()
  await note.locator('.tn-act button', { hasText: '收下這個說法' }).click()
  await p.waitForFunction(() => document.querySelector('#thing-note .tn-act-done'), null, { timeout: 5000 }).catch(() => {})
  check('提案：收下送出 yes', /views\/verdicts .*"faceId":"V2".*"verdict":"yes"/.test(p.posts.at(-1) ?? '') && (await note.locator('.tn-act-done').count()) === 1, p.posts.join('|'))
  await p.evaluate(() => { location.hash = '#sea/ahead' })
  const pick = () => __chart.things().find((t) => /^ahead\//.test(t.key) && !/report|done-|ev-|wl-/.test(t.key))?.key
  const key = await (await p.waitForFunction(pick, null, { timeout: 10000 })).jsonValue()
  await p.context().close()
  const q = await open(`#sea/${key}`)
  await ready(q)
  await q.waitForFunction((k) => location.hash === `#sea/${k}` && document.querySelector('#thing-note') && !document.querySelector('#thing-note').hidden, key, { timeout: 8000 }).catch(() => {})
  check('直接開任務網址到得了那一件', (await q.locator('#thing-note').isVisible()) && decodeURIComponent(q.url()).endsWith(`#sea/${key}`), `${key} ${q.url()}`)
  // 任務還沒到就先點去別處：資料到了不能把人拉回來；沒走開的要接得上。有沒有明日報告都一樣
  await Promise.all([false, true].flatMap((noReport) => ['', 'ideas', 'today'].map(async (to) => {
    const w = await open(`#sea/${key}`, { late: 6000, noReport })
    await w.waitForSelector('[data-testid=sea-world][data-ready]', { timeout: 20000 })
    if (to) await w.locator(`#places button[data-place=${to}]`).click()
    await w.waitForFunction(() => __chart.things().length > 0 && document.querySelector('#places button[data-place=ahead]:not([hidden])'), null, { timeout: 15000 }).catch(() => {})
    await w.waitForTimeout(7000)
    const got = await w.evaluate(() => `${__chart.state().place} ${__chart.state().thing}`)
    check(`任務晚到${noReport ? '（沒有明日報告）' : ''}・${to ? `先點去 ${to} 不被拉回` : '沒走開就接上'}`, to ? got.startsWith(`${to} `) && !got.includes(key) : got.includes(key), got)
    await w.context().close()
  })))
  check('提案與任務 pageerror 為 0', p.errors.length + q.errors.length === 0, [...p.errors, ...q.errors].join('|'))
  await q.context().close()
}

// 2c. 手機
const testPhone = async () => {
  const view = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  await Promise.all([['#sea/ideas/how', 'm-how'], ['#sea/heart/P1', 'm-rule'], ['#sea/ideas/X-0a1b2c01', 'm-maybe'], ['#sea/ahead/report', 'm-report']].map(async ([h, n]) => {
    const p = await open(h, { view })
    await ready(p); await shot(p, n)
    check(`手機 ${h} 不超出畫面、沒有錯誤`, p.errors.length === 0 && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), p.errors.join('|'))
    await p.context().close()
  }))
}

// 3. 文字版：心得、想法、今天、往前全列出且點得到海上那一件
const testTextViews = async () => {
  const p = await open('#sea/heart')
  await ready(p)

  // 心得文字版
  await p.locator('#btn-toggle-text').click()
  await p.waitForTimeout(300)
  const heartTv = await p.locator('#text-view').innerText()
  check('文字版・心得列得出人生觀／判準／心得／橋／拉扯',
    /時間/.test(heartTv) && /改過/.test(heartTv) && /先保住早上/.test(heartTv) && /早上跟陪伴都要留白/.test(heartTv) && /交代清楚跟忍住不插手/.test(heartTv),
    heartTv.slice(0, 300))
  check('文字版・心得寫得出最新的與接著哪一則', /最新的/.test(heartTv) && /改變了：從照清單到看當天/.test(heartTv), heartTv.slice(0, 400))
  // 點得到海上那一件
  await p.locator('#text-view button[data-key="heart/P1"]').first().click()
  await p.waitForTimeout(900)
  check('文字版點判準回到海上那一件', p.url().endsWith('#sea/heart/P1') && (await p.locator('#text-view').isHidden()), p.url())

  // 想法文字版
  await p.evaluate(() => { location.hash = '#sea/ideas' })
  await p.waitForTimeout(900)
  await p.locator('#btn-toggle-text').click()
  await p.waitForTimeout(300)
  const ideasTv = await p.locator('#text-view').innerText()
  check('文字版・想法列得出全部想法／可能的想法／反覆回來／怎麼想的',
    /把陽台改成小菜園/.test(ideasTv) && /把菜園收成寫進相簿/.test(ideasTv) && /同一件事想了又想/.test(ideasTv) && /先問為什麼要做/.test(ideasTv),
    ideasTv.slice(0, 300))
  await p.locator('#text-view .idea-say button', { hasText: '先擱著' }).first().click(); await p.waitForTimeout(200)
  check('文字版點狀態：輸入框填好、還沒送出', /^💡🗄️ IDEA-\d{4}「.+」封存/.test(await p.locator('#text-view .idea-say textarea').inputValue()) && talks(p).length === 0)
  await shot(p, 'idea-say-text')
  await p.locator('#btn-toggle-text').click()
  await p.waitForTimeout(200)

  // 今天文字版
  await p.evaluate(() => { location.hash = '#' })
  await p.waitForTimeout(900)
  await p.locator('#btn-toggle-text').click()
  await p.waitForTimeout(300)
  const todayTv = await p.locator('#text-view').innerText()
  check('文字版・今天列得出推播', /控制點怎麼挑/.test(todayTv), todayTv.slice(0, 260))
  await p.locator('#btn-toggle-text').click()
  await p.waitForTimeout(200)

  // 往前文字版
  await p.evaluate(() => { location.hash = '#sea/ahead' })
  await p.waitForTimeout(900)
  await p.locator('#btn-toggle-text').click()
  await p.waitForTimeout(300)
  const aheadTv = await p.locator('#text-view').innerText()
  check('文字版・往前列得出明日報告', /明日報告/.test(aheadTv) && /整理欄位對照表/.test(aheadTv), aheadTv.slice(0, 260))

  check('文字版流程 pageerror 為 0', p.errors.length === 0, p.errors.join('|'))
  await p.context().close()
}

// 4. 舊網址轉址 + 沒海圖／沒立體繪圖
const testRedirectsAndFallbacks = async () => {
  const p = await open('')
  await ready(p)
  const redirects = [
    ['#ideas', '#sea/ideas'],
    ['#future/ideas', '#sea/ideas'],
    ['#ideas/IDEA-0001', '#sea/ideas/IDEA-0001'],
    ['#ideas/X-0a1b2c01', '#sea/ideas/X-0a1b2c01'],
    ['#ideas/all', '#sea/ideas'],
    ['#ideas/w/2026-12-21', '#sea/ideas'],
    ['#future/maybe', '#sea/ideas/maybe'],
    ['#thought', '#sea/ideas/how'],
    ['#past/thought', '#sea/ideas/how'],
    ['#past/views', '#sea/heart'],
    ['#past/islands', '#sea/heart'],
    ['#view/V1', '#sea/heart/V1'],
    ['#past/principles', '#sea/heart'],
    [`#insight/${firstInsId}`, `#sea/heart/${firstInsId}`],
  ]
  for (const [from, to] of redirects) {
    await p.evaluate((h) => { location.hash = h }, from)
    await p.waitForTimeout(350)
    const got = decodeURIComponent(new URL(p.url()).hash)
    check(`舊網址 ${from} → ${to}`, got === to && await p.locator('.sea-root').isVisible(), got)
  }
  check('舊網址轉址 pageerror 為 0', p.errors.length === 0, p.errors.join('|'))
  await p.context().close()

  // 沒海圖／沒立體繪圖：退回對應舊頁（不無窮迴圈）
  const fallbacks = [
    ['#sea/ideas/IDEA-0001', '#ideas/IDEA-0001'],
    ['#sea/ideas/X-0a1b2c01', '#ideas/maybe/X-0a1b2c01'],
    ['#sea/heart/V1', '#view/V1'],
    ['#sea/heart/P1', '#past/principles/P1'],
    [`#sea/heart/${firstInsId}`, `#insight/${firstInsId}`],
  ]
  await Promise.all(fallbacks.map(async ([from, to]) => {
    const g = await open(from, { sea: false })
    await g.waitForTimeout(1500)
    const got = decodeURIComponent(new URL(g.url()).hash)
    check(`沒有海圖 ${from}：網址留著，可以再試`, (got === from || got === to) && await g.getByTestId('sea-down').isVisible() && g.errors.length === 0, `${got} ${g.errors.join('|')}`)
    await g.context().close()
  }))

  const ng = await open('#sea/heart/V1', { nogl: true })
  await ng.waitForTimeout(1800)
  const gotNg = decodeURIComponent(new URL(ng.url()).hash)
  check('沒有立體繪圖：人生觀用文字讀', gotNg === '#sea/heart/V1' && /人生觀/.test(await ng.locator('#text-view').innerText()) && ng.errors.length === 0, `${gotNg} ${ng.errors.join('|')}`)
  await ng.context().close()
}

// 5. 長說明欄滾輪／鍵盤到頂到底不換項目；左右鍵與海面上滾輪照舊換項目
const testNoteWheelOverscroll = async () => {
  const p = await open(`#sea/heart/${NEW.id}`, { view: { viewport: { width: 1280, height: 540 }, deviceScaleFactor: 1 } })
  await ready(p)
  const body = p.locator('#thing-note .tn-body')
  const metrics = () => body.evaluate((el) => ({ st: el.scrollTop, ch: el.clientHeight, sh: el.scrollHeight }))
  const m0 = await metrics()
  check('長說明欄：內文確實超出可捲動', m0.sh > m0.ch + 2, JSON.stringify(m0))
  const startHash = new URL(p.url()).hash
  const box = await body.boundingBox()
  check('長說明欄：取得內文區域位置', !!box, JSON.stringify(box))
  if (box) {
    // 滑鼠移到說明欄內文上，用真的滾輪滾到底
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let i = 0; i < 25; i++) {
      const m = await metrics()
      if (m.st + m.ch >= m.sh - 2) break
      await p.mouse.wheel(0, 260)
      await p.waitForTimeout(60)
    }
    // 停 700ms 後再多滾數次，不應換項目且仍停在底
    await p.waitForTimeout(700)
    for (let i = 0; i < 5; i++) {
      await p.mouse.wheel(0, 240)
      await p.waitForTimeout(100)
    }
    await p.waitForTimeout(400)
    const mBot = await metrics()
    check('長說明欄：滾到底停 700ms 後再滾，網址不變且仍在底',
      new URL(p.url()).hash === startHash && mBot.st + mBot.ch >= mBot.sh - 2,
      `${new URL(p.url()).hash} ${JSON.stringify(mBot)}`)

    // 往上滾回頂、停 700ms 後再滾過頂，同樣不換項目且停在頂
    for (let i = 0; i < 25; i++) {
      const m = await metrics()
      if (m.st <= 1) break
      await p.mouse.wheel(0, -260)
      await p.waitForTimeout(60)
    }
    await p.waitForTimeout(700)
    for (let i = 0; i < 5; i++) {
      await p.mouse.wheel(0, -240)
      await p.waitForTimeout(100)
    }
    await p.waitForTimeout(400)
    const mTop = await metrics()
    check('長說明欄：往上滾過頂，網址不變且仍在頂',
      new URL(p.url()).hash === startHash && mTop.st <= 1,
      `${new URL(p.url()).hash} ${JSON.stringify(mTop)}`)

    // ArrowDown 捲到底後再按多次，同樣不換項目
    for (let i = 0; i < 35; i++) {
      const m = await metrics()
      if (m.st + m.ch >= m.sh - 2) break
      await p.keyboard.press('ArrowDown')
      await p.waitForTimeout(30)
    }
    for (let i = 0; i < 6; i++) {
      await p.keyboard.press('ArrowDown')
      await p.waitForTimeout(60)
    }
    await p.waitForTimeout(400)
    const mKeyBot = await metrics()
    check('長說明欄：ArrowDown 到底再按多次，網址不變且仍在底',
      new URL(p.url()).hash === startHash && mKeyBot.st + mKeyBot.ch >= mKeyBot.sh - 2,
      `${new URL(p.url()).hash} ${JSON.stringify(mKeyBot)}`)

    // ArrowRight 會換項目
    await p.keyboard.press('ArrowRight')
    await p.waitForTimeout(800)
    const afterRightHash = new URL(p.url()).hash
    check('長說明欄：ArrowRight 會換項目', afterRightHash !== startHash && /^#sea\/heart\//.test(afterRightHash), `${startHash} → ${afterRightHash}`)

    // 滑鼠移到海面上滾輪仍會換項目（避開說明欄與頂部控制列）
    const noteBox = await p.locator('#thing-note').boundingBox()
    const seaX = noteBox && noteBox.x > 260 ? Math.round(noteBox.x / 2) : 160
    const seaY = 260
    await p.mouse.move(seaX, seaY)
    await p.waitForTimeout(500)
    await p.mouse.wheel(0, 240)
    await p.waitForTimeout(800)
    const afterSeaWheelHash = new URL(p.url()).hash
    check('滑鼠在海面上滾輪仍會換項目', afterSeaWheelHash !== afterRightHash && /^#sea\/heart\//.test(afterSeaWheelHash), `${afterRightHash} → ${afterSeaWheelHash}`)
  }
  check('長說明欄滾輪／鍵盤測試 pageerror 為 0', p.errors.length === 0, p.errors.join('|'))
  await p.context().close()
}

await Promise.all([testHeart(), testIdeaSea(), testIdeaTyping(), testIdeaPhone(), testIdeasAndToday(), testActs(), testProposalAndTask(), testPhone(), testTextViews(), testRedirectsAndFallbacks(), testNoteWheelOverscroll()])
await browser.close()
server.close()
console.log(failed ? `${failed} 項沒過` : '全部通過')
process.exit(failed ? 1 : 0)
