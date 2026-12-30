// 7.6.0：燈塔、找東西、跟 HERMES 說、就地改寫、文字版，還有「海上沒有任何通往舊頁的連結」。全部虛構資料。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-tower.e2e.mjs
import { at, TODAY, SEA, data, T0, CASE, COLD, enc, REP, open, ready, shot, hashOf, go, note, clean, check, run, finish } from './fixtures/sea-page.mjs'

const ago = (min) => new Date(Date.now() - min * 6e4).toISOString()
const push = (feed, ageMin, level = 'ok', reason = null) => ({ feed, label: null, page: '一片海', path: '', lastOk: ago(ageMin), lastFail: null, lastError: null, ageMin, expectedEveryMin: 10, bytes: 1, okCount: 1, failCount: 0, level, lastChange: ago(ageMin), lastSent: ago(ageMin), items: 12, reason })
const job = (name, schedule, last, result = 0) => ({ name, schedule, lastRunTime: ago(last), lastTaskResult: result, nextRunTime: null, state: 'Ready' })
data['/api/hermes-status'] = {
  available: true, stale: false, computedAt: ago(2), cpuPercent: 21, memPercent: 63, disks: [{ drive: 'C:', percentUsed: 71, freeGb: 140, totalGb: 480 }], storage: [{ key: 'a', label: '相片', bytes: 9e10 }, { key: 'b', label: '備份', bytes: 4e10 }],
  containers: [{ name: 'portal', status: 'Up 12 days', health: 'healthy' }, { name: 'graph', status: 'Up 3 hours', health: 'unhealthy' }],
  scheduledTasks: [job('讀日記', '每日 07:10、21:30', 90), job('排好位置', '每日 03:00', 500), job('每週整理', '每週一 05:30', 4000), job('看看有沒有新的', '每 3 分鐘', 2), job('壞掉的班', '每日 04:20', 400, 1)],
  pushers: [push('feed-sea-world', 4), push('feed-topics', 6), push('hermes-timeline', 9), push('feed-repo-tree', 700, 'warn', '超過 12 小時沒有送到')],
}
data['/api/hermes-chat/status'] = { configured: true, gateway: true, sessionId: 's', lastMessageAt: null, idleMinutes: 5, restart: null }
data['/api/hermes-chat/messages'] = { messages: [{ id: 1, role: 'user', content: '幫我看昨天的日報有沒有寫好', at: Date.now() / 1000 - 86400 }, { id: 2, role: 'assistant', content: '寫好了\n\n昨天的日報在早上七點十分寫好，一共九段。', at: Date.now() / 1000 - 86300 }] }
data['/api/hermes-usage'] = { days: [], entries: [], balance: { enteredAt: ago(5), balanceUsd: 41, capUsd: 60, refillAt: null, monthUsedUsd: 19, note: 'auto' }, forecast: { daysUntilEmpty: 40, level: 'ok' }, scope: '' }
data['/api/paid-services'] = { fetchedAt: ago(1), tavily: { status: 'ok', data: { plan: null, used: 200, limit: 1000, accountUsed: null, accountLimit: null } }, deepseek: { status: 'ok', data: { available: true, balances: [{ currency: 'USD', total: 9.5, granted: 0, toppedUp: 9.5 }] } } }
data['/api/feed/gemini-usage'] = { available: true, receivedAt: ago(3), payload: { month: new Date().toISOString().slice(0, 7), usedUsd: 2, capUsd: 8, calls: 14, model: 'gemini-4-neon', last: { at: ago(600), error: '' } } }
const h = (kind, id, title, date = null, snippet = '') => ({ kind, id, title, snippet, date, score: 1 })
const FOUND = { q: '圖資', total: 9, tookMs: 5, best: h('topic', T0.id, SEA.stars[0].t), facets: { months: [{ ym: TODAY.slice(0, 7), count: 4 }] }, groups: [
  { kind: 'topic', count: 1, items: [h('topic', T0.id, SEA.stars[0].t)] }, { kind: 'case', count: 1, items: [h('case', CASE, CASE)] },
  { kind: 'event', count: 6, items: [h('event', 'E0', '定版會議', at(1), '把欄位定下來'), h('event', 'E1', '跟廠商對欄位', at(4))] }, { kind: 'object', count: 1, items: [h('object', '測站甲', '測站甲')] },
] }
data['/api/search'] = FOUND
const sse = (...L) => L.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('')
const talkOver = (events, more = {}) => ({ 'POST /api/hermes-chat/messages': { runId: 'r1', sessionId: 's', isNew: false }, 'GET /api/hermes-chat/runs/r1/events': () => ({ body: sse(...events), contentType: 'text/event-stream' }), ...more })
const bar = (p, t) => p.locator('#mind-bars button', { hasText: t }).first().click().then(() => p.waitForTimeout(1500))
const body = (p) => p.locator('#text-view').innerText()

// 點版本號＝版本歷程：今天有主機紀錄也要停在最新一版；燈塔的資料卡住也要開得起來
const testVersion = async () => {
  const { readFileSync } = await import('node:fs'), V = [...readFileSync(new URL('../src/versionHistoryModel.ts', import.meta.url), 'utf8').matchAll(/^ {4}version: '([\d.]+)'/gm)].map((m) => m[1])
  const act = { activity: Array.from({ length: 8 }, (_, i) => ({ id: i, message: `虛構主機紀錄 ${i}`, occurredAt: new Date().toISOString() })) }
  const press = async (p) => { await p.getByTestId('m-btn-ver').click(); await p.waitForFunction((v) => decodeURIComponent(location.hash).endsWith(`/~ver/v${v}`), V[0], { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(900) }
  for (const [name, hash, over] of [['今天有主機紀錄', '', { 'GET /api/hermes-activity': act }], ['從日子點', `#time/day/${at(1)}`, {}], ['燈塔資料一直沒回來', '', { slow: /github|hermes-status|hermes-activity/ }]]) {
    const p = await open(hash, { over, hang: over.slow }); await ready(p); await press(p)
    check(`版本號・${name}：打開版本歷程、停在最新一版`, hashOf(p) === `#sea/tower/~ver/v${V[0]}` && (await note(p)).includes(`共 ${V.length} 版`), `${hashOf(p)} ${await note(p).catch(() => '沒有說明')}`)
    if (name === '今天有主機紀錄') {
      await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900); check('版本歷程往前是上一版', hashOf(p) === `#sea/tower/~ver/v${V[1]}`, hashOf(p))
      await press(p); check('讀到一半再點版本號，回到最新一版', hashOf(p) === `#sea/tower/~ver/v${V[0]}`, hashOf(p)); await shot(p, 'version')
      await p.locator('#btn-toggle-text').click(); await p.waitForTimeout(500); check('文字版讀得到版本歷程', (await body(p)).includes(V[0]) && (await body(p)).includes(V.at(-1)))
    }
    await clean(p, `版本號・${name}`)
  }
  // 資料還沒到就點了版本號、又走去燈塔別處：到齊之後要接得上
  await Promise.all([['跟 HERMES 說', '#sea/tower/~talk', /第 \d+ 句/], ['一艘船', '#sea/tower/b-graph', /自我檢查沒過/], ['機器', '#sea/tower/~box', /1 艘船有狀況/]].map(async ([name, to, re]) => {
    const p = await open('', { over: { 'GET /api/github/repos': 404 }, slow: 1 }); await ready(p); await p.getByTestId('m-btn-ver').click(); await p.waitForTimeout(700); const early = await p.evaluate(() => location.hash); await go(p, to, 600); const before = await note(p); p.release(); await p.waitForTimeout(3000)
    check(`資料晚到・${name}：先開得了版本歷程，到齊後接上`, /~ver/.test(early) && !re.test(before) && re.test(await note(p)), `${early} 之前：${before} 之後：${await note(p)}`); await clean(p, `資料晚到・${name}`)
  }))
  // 資料還沒到就先說了一句：到齊後舊的對話要補在前面；人已經走去別處的，也接得上
  await Promise.all([['留在這裡', null, /共 4 句/], ['走去一艘船', '#sea/tower/b-graph', /自我檢查沒過/], ['剛說的已經存進去', null, /共 4 句/]].map(async ([name, to, re], i) => {
    const old = data['/api/hermes-chat/messages'].messages, saved = i === 2 ? { 'GET /api/hermes-chat/messages': { messages: [...old, { id: 3, role: 'user', content: '在嗎', at: Date.now() / 1000 }, { id: 4, role: 'assistant', content: '在', at: Date.now() / 1000 }] } } : {}
    const p = await open('', { slow: 1, over: talkOver([{ event: 'run.completed', output: '在' }], saved) }); await ready(p); await p.getByTestId('m-btn-ver').click(); await p.waitForTimeout(700); await go(p, '#sea/tower/~talk', 700)
    await speak(p, '在嗎'); await p.waitForTimeout(800); const before = await note(p); if (to) await go(p, to, 600); p.release(); await p.waitForTimeout(3000)
    check(`先說了一句・${name}：到齊後接上`, /共 2 句/.test(before) && re.test(await note(p)), `之前：${before} 之後：${await note(p)}`); await clean(p, `先說了一句・${name}`)
  }))
  const w = await open('', { slow: 1, over: talkOver([{ event: 'run.completed', output: '在' }]) }); await ready(w); await w.getByTestId('m-btn-ver').click(); await w.waitForTimeout(700); await go(w, '#sea/tower/~talk', 700)
  await w.locator('#thing-note button', { hasText: '說一句' }).click(); await w.locator('#ink textarea').fill('打到一半'); w.release(); await w.waitForTimeout(2500)
  check('正在打字時資料到了：字還在', await w.locator('#ink textarea').isVisible() && await w.locator('#ink textarea').inputValue() === '打到一半'); await clean(w, '打字中')
  const m = await open('#sea/tower', { view: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } }); await ready(m); await bar(m, '版本歷程'); check('手機從燈塔進版本歷程', /~ver/.test(hashOf(m)), hashOf(m)); await shot(m, 'version-m'); await clean(m, '手機版本歷程')
}
const testTower = async () => {
  const p = await open(''); await ready(p)
  await p.getByTestId('m-btn-sys').click(); await p.waitForTimeout(2200)
  check('頂欄的燈帶到燈塔', hashOf(p) === '#sea/tower' && /要看一下/.test(await note(p)), `${hashOf(p)} ${await note(p)}`); await shot(p, 'tower')
  for (const [t, re] of [['知識怎麼流', /一層一層往上/], ['送來的資料', /4 種資料，1 種晚到/], ['班表', /另外 1 件一直在跑/], ['機器', /1 艘船有狀況/], ['燈油', /油面多高/], ['倉庫', /15 個倉庫/]]) { await bar(p, t); check(`燈塔・${t}`, re.test(await note(p)), await note(p)); await shot(p, `tower-${t}`) }
  await go(p, '#sea/tower/o-gemini'); check('Gemini 付費：剩幾成、用掉多少、去哪看餘額', /還剩 75%/.test(await note(p)) && /2\.00 美元/.test(await note(p)) && await p.locator('#thing-note a[href="https://aistudio.google.com/billing"]').isVisible(), await note(p)); await shot(p, 'tower-gemini')
  await p.locator('#thing-note button', { hasText: '現在再看一次' }).click(); await p.waitForTimeout(900); check('Gemini 付費：再看一次還是它', /還剩 75%/.test(await note(p)), await note(p))
  await go(p, '#sea/tower/b-graph'); check('點一艘船：說出哪裡不對', /自我檢查沒過/.test(await note(p)), await note(p))
  await go(p, '#sea/tower/f-feed-sea-world'); await p.locator('#thing-note button', { hasText: '去看' }).click(); await p.waitForTimeout(1500); check('浮標去的地方在海上', ['', '#'].includes(hashOf(p)) && await p.locator('.sea-root').isVisible(), hashOf(p))
  await go(p, '#sea/tower/~log', 2200); check('航海日誌讀得到', /第 \d+ 則/.test(await note(p)), await note(p)); await shot(p, 'log')
  await clean(p, '燈塔')
  const late = await open('#sea/tower/~jobs'); await ready(late); await late.waitForTimeout(1200)
  check('直接開燈塔的網址：資料到了就接上', hashOf(late).startsWith('#sea/tower/~jobs') && /班表/.test(await note(late)), `${hashOf(late)} ${await note(late)}`); await clean(late, '直接開')
  const bad = await open('#sea/tower', { over: { '/api/hermes-status': 500 } }); await ready(bad); await bad.waitForTimeout(1200)
  check('主機讀不到：說讀不到，不說都好', /讀不到/.test(await note(bad)) && !/全部好好的|都在/.test(await note(bad)), await note(bad)); await go(bad, '#sea/tower/~box'); check('機器讀不到也說', /讀不到/.test(await note(bad)), await note(bad)); await clean(bad, '主機讀不到')
}

const testFind = async () => {
  const p = await open(''); await ready(p)
  await p.keyboard.press('Control+k'); await p.keyboard.type('圖資'); await p.waitForTimeout(600); await p.locator('#search-results .is-more').click(); await p.waitForTimeout(2500)
  check('找到的攤在水上', hashOf(p).startsWith('#sea/find/圖資') && /第 1 則/.test(await note(p)), `${hashOf(p)} ${await note(p)}`); await shot(p, 'find')
  await bar(p, '事件'); check('只看一類', hashOf(p).includes('~event') && /共 2 則/.test(await note(p)), `${hashOf(p)} ${await note(p)}`)
  await p.locator('#thing-note button', { hasText: '圖資系統' }).click(); await p.waitForTimeout(1500); check('從找到的走到那艘船', hashOf(p).startsWith('#sea/cases/'), hashOf(p)); await clean(p, '找東西')
  const e = await open('#sea/find/沒有的', { over: { '/api/search': { q: '', total: 0, tookMs: 1, groups: [], best: null, facets: { months: [] } } } }); await ready(e); await e.waitForTimeout(800); check('沒找到：說沒有', /還沒有這個/.test(await note(e)), await note(e)); await clean(e, '沒找到')
  const f = await open('#sea/find/x', { over: { '/api/search': 500 } }); await ready(f); await f.waitForTimeout(800); check('找不成跟沒有要分清楚', /沒有找成/.test(await note(f)), await note(f)); await clean(f, '找不成')
}

const speak = async (p, t) => { await p.locator('#thing-note button', { hasText: '說一句' }).click(); await p.fill('#ink textarea', t); await p.keyboard.press('Enter'); await p.waitForTimeout(2200) }
const testTalk = async () => {
  const p = await open('#sea/tower/~talk', { over: talkOver([{ event: 'tool.started', tool: 'read', preview: '日報' }, { event: 'run.completed', output: '都好\n沒有漏掉的。' }]) }); await ready(p); await p.waitForTimeout(1000)
  check('以前說過的在水上，也講清楚它能做什麼', /第 2 句/.test(await note(p)) && /直接刪檔/.test(await note(p)), await note(p))
  await speak(p, '今天呢'); check('說一句：送出去，回話回來', p.posts.some((x) => x.includes('今天呢')) && /第 4 句/.test(await note(p)), `${p.posts.join('|')} ${await note(p)}`); await shot(p, 'talk'); await clean(p, '說話')
  const a = await open('#sea/tower/~talk', { over: talkOver([{ event: 'approval.request', command: '重啟服務', description: '會停 15 秒', requestId: 'q1' }], { 'GET /api/hermes-chat/runs/r1': { status: 'waiting_for_approval', approval: { command: '重啟服務', description: '會停 15 秒', requestId: 'q1' } }, 'POST /api/hermes-chat/runs/r1/approval': { success: true } }) }); await ready(a); await a.waitForTimeout(1000)
  await speak(a, '重啟它'); check('要核准的：給准許與不要做，沒按之前不送', (await a.locator('#thing-note button', { hasText: '准許這一次' }).count()) === 1 && !a.posts.some((x) => x.includes('approval')), await note(a)); await shot(a, 'talk-ask')
  await a.locator('#thing-note button', { hasText: '不要做' }).click(); await a.waitForTimeout(500); check('不要做：送出拒絕', a.posts.some((x) => x.includes('approval') && x.includes('deny')), a.posts.join('|')); await clean(a, '核准')
  const n = await open('#sea/tower/~talk', { over: { '/api/hermes-chat/messages': { messages: [] }, 'POST /api/hermes-chat/messages': 500 } }); await ready(n); await n.waitForTimeout(1000)
  await speak(n, '在嗎'); check('沒說過話也能開口；送不出去會說', /沒有送出去/.test(await n.evaluate(() => JSON.stringify(__chart.things().length) + document.body.innerText)) || /第 2 句/.test(await note(n)), await note(n)); await shot(n, 'talk-fail'); await clean(n, '送不出去')
}

const testActs = async () => {
  const p = await open(`#sea/stars/${T0.id}/~text`); await ready(p); await p.waitForTimeout(800)
  for (let i = 0; i < 12 && !(await p.locator('#thing-note button', { hasText: '改寫這句' }).count()); i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(350) }
  await p.locator('#thing-note button', { hasText: '改寫這句' }).click(); await p.fill('#ink textarea', '先看天空再看地面'); await p.keyboard.press('Enter'); await p.waitForTimeout(900)
  check('做法就地改寫：送出去，畫面說改過了', p.posts.some((x) => x.includes('先看天空再看地面') && x.includes('fix')) && /你改過了/.test(await note(p)), `${p.posts.join('|')} ${await note(p)}`); await shot(p, 'edit'); await clean(p, '改寫')
  const f = await open(`#sea/stars/${T0.id}/~text`, { fail: 500 }); await ready(f); await f.waitForTimeout(800)
  for (let i = 0; i < 12 && !(await f.locator('#thing-note button', { hasText: '這句不對' }).count()); i++) { await f.keyboard.press('ArrowRight'); await f.waitForTimeout(350) }
  await f.locator('#thing-note button', { hasText: '這句不對' }).click(); await f.waitForTimeout(900); check('存不進去：放回原樣，也說出來', !/你說這句不對/.test(await note(f)) && /沒有存成/.test(await f.locator('#tie-hint').innerText()), await note(f)); await clean(f, '存不進去')
}

const OLD = ['#home', '#present', '#past', '#future?full', '#graph', '#repos', '#architecture', '#knowledge', `#knowledge/${T0.id}?full`, '#dossier', `#dossier/case/${enc(CASE)}?full`, '#dossier/event/E0', `#dossier/object/${enc('測站甲')}`, '#thing/event/E0', '#ideas', '#past/islands', '#past/reports', '#past/thought', '#year', '#food', '#trips', '#dim/calm', '#goal/G-01?full', '#nope']
const testNoExit = async () => {
  // 每一處、每一件的連結與按鈕：網址都要是海上認得的，畫面不能離開海
  const p = await open(''); await ready(p); const bad = []
  for (const x of OLD) { await go(p, x, 420); if (!(await p.locator('.sea-root').isVisible()) || !/^#?$|^#(sea|time|isle|isles|case)\b/.test(hashOf(p))) bad.push(`${x}→${hashOf(p)}`) }
  check(`舊網址 ${OLD.length} 個都落在海上`, bad.length === 0, bad.join('、'))
  await go(p, '#thing/event/E0', 1500); check('一件事的舊網址：到那趟船的那一件', hashOf(p) === `#sea/cases/${CASE}/~walk/E0`, hashOf(p))
  const out = await p.evaluate(async (places) => {
    const L = []; for (const h of places) { location.hash = h; await new Promise((r) => setTimeout(r, 500)); for (const a of document.querySelectorAll('.m-shell a[href]')) { const x = a.getAttribute('href'); if (x.startsWith('#') ? !/^#(sea|time|isle|isles|case)\b/.test(x) : !/^https?:|^\/api\/auth/.test(x)) L.push(`${h}：${x}`) } if (/看完整|開啟原頁|舊版/.test(document.querySelector('.sea-root').innerText)) L.push(`${h}：字`) }
    return [...new Set(L)]
  }, ['#', '#sea/dims', '#sea/cases', `#sea/cases/${enc(CASE)}`, `#sea/cases/${enc(COLD)}`, `#sea/stars/${T0.id}`, `#sea/people/${enc('阿明')}`, `#sea/reports/${enc(REP.path)}`, '#sea/sun', '#sea/year', '#sea/heart', '#sea/ideas', '#sea/trips', '#sea/tower', '#sea/ahead', '#time/day'])
  check('海上沒有通往舊頁的連結', out.length === 0, out.join('、')); await clean(p, '沒有舊頁出口')
}

const testText = async () => {
  const p = await open('', { nogl: true }); await p.waitForSelector('#text-view:visible', { timeout: 15000 }); await p.waitForTimeout(1500)
  check('只有文字時沒有「回到海圖」這種做不到的鈕', !(await p.locator('#btn-toggle-text').isVisible()))
  for (const [x, re] of [['#', /今天・文字版/], ['#sea/dims', /最高 \d+/], ['#sea/dims/calm', /從容/], ['#time/day', /日報（\d+）/], [`#time/day/${at(1)}`, /前一期/], ['#time/week', /週報（\d+）/], ['#sea/stars', /做法/], [`#sea/stars/${T0.id}`, /怎麼做/], ['#sea/cases', new RegExp(CASE)], [`#sea/cases/${enc(CASE)}`, /全部經過（11）/], [`#sea/people/${enc('阿明')}`, /往來（\d+）/], ['#sea/reports', new RegExp(REP.title.slice(0, 5))], [`#sea/reports/${enc(REP.path)}`, /讀內文/], ['#sea/year', /平均/], ['#sea/sun', /把時間自主權/], ['#sea/heart', /人生觀/], ['#sea/ideas', /想法/], ['#sea/trips', /台灣/], ['#sea/ahead', /往前|任務/], ['#isles', /業務群島/], ['#sea/tower', /知識怎麼流/], ['#sea/tower/~jobs', /每週整理/], ['#sea/tower/~log', /航海日誌/], ['#sea/tower/~talk', /幫我看昨天的日報/], ['#sea/find/圖資', /找到 9 件/], ['#thing/event/E0', /全部經過/]]) {
    await go(p, x, 700); const s = await body(p); check(`文字版 ${decodeURIComponent(x)}`, re.test(s) && !/undefined|NaN|\[object/.test(s), s.slice(130, 420))
  }
  await go(p, `#sea/cases/${enc(CASE)}`, 600); await p.locator('#text-view button', { hasText: '當時怎麼寫的' }).first().click(); await p.waitForTimeout(700); check('文字版：按了才抓原文', !/讀取中/.test(await body(p)))
  await p.locator('#text-view .tv-find input').first().fill('圖資'); await p.keyboard.press('Enter'); await p.waitForTimeout(900); check('文字版找得了東西', hashOf(p) === '#sea/find/圖資' && /找到 9 件/.test(await body(p)), hashOf(p))
  await clean(p, '文字版')
  const t = await open('#sea/tower/~talk', { nogl: true, over: talkOver([{ event: 'run.completed', output: '在\n有什麼事' }]) }); await t.waitForTimeout(3000)
  await t.locator('#text-view input[aria-label="跟 HERMES 說"]').fill('在嗎'); await t.keyboard.press('Enter'); await t.waitForTimeout(1500); check('文字版也能說話', /在嗎/.test(await body(t)) && /有什麼事/.test(await body(t)), (await body(t)).slice(-200)); await clean(t, '文字版說話')
}

const testPhone = async () => {
  const p = await open('#sea/tower', { view: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.5 } }); await ready(p); await shot(p, 'm-tower')
  for (const x of ['#sea/tower/~flow', '#sea/tower/~jobs', '#sea/tower/~repos', '#sea/tower/~oil', '#sea/tower/~talk', '#sea/find/圖資', `#sea/stars/${T0.id}/~chart`, `#sea/reports/${enc(REP.path)}/~read`]) { await go(p, x, 2000); if (x.endsWith('~oil')) await shot(p, 'm-oil'); check(`手機 ${x}：不會左右捲`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(p, `m-${x.split('/').pop().replace(/\W/g, '')}`) }
  await clean(p, '手機')
}

await Promise.all([run('燈塔', testTower), run('找', testFind), run('說話', testTalk), run('就地改寫', testActs), run('沒有出口', testNoExit), run('文字版', testText), run('手機', testPhone)].concat(run('版本歷程', testVersion)))
await finish()
