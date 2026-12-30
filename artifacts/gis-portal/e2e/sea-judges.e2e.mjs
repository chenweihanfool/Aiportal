// 業務裡的判斷（7.8.0）：步驟島上看得到靠什麼決定、點開看得到從哪來用在哪、從案件連得回來。用後端格式的虛構資料。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-judges.e2e.mjs
import { at, TODAY, CASE, enc, open, ready, text, shot, hashOf, go, note, clean, check, run, finish } from './fixtures/sea-page.mjs'

const step = (n, d, stop, x = {}) => ({ id: `s${n}`, d: at(d), case: CASE, ev: `E${n - 1}`, stop, role: n === 1 ? 'born' : 'used', t: `第 ${n} 次遇到`, met: '兩次差太多', chose: '不採用那一點', got: '其餘合格', gotS: '其餘合格', off: '', quote: '不採用該點，其餘合格', from: '虛構的事件紀錄', ...x })
const use = (i, steps, next = []) => ({ id: `aa-${i}`, t: `第 ${i} 條虛構判斷`, s: `判斷 ${i}`, rule: `遇到第 ${i} 種情況就這樣做。`, star: '', steps, next })
const NEXT = { id: 'n1', d: at(-20), case: CASE, stop: 'bb/in', role: 'next', t: '下一份虛構報告', got: '要照這條寫清楚', gotS: '要寫清楚', quote: '下一份報告還沒寫', from: '虛構的事件紀錄', guess: true }
const pay = (uses) => ({ '/api/feed/case-judgments': { available: true, payload: { generatedAt: `${TODAY}T00:00:00+08:00`, uses } } })
const ONE = pay([use(1, [step(1, 9, 'aa/in'), step(2, 5, 'aa/out', { role: 'changed', off: '以前照用' })], [NEXT])])
const MANY = pay(Array.from({ length: 30 }, (_, i) => use(i + 1, [step(1, 30 - i, 'aa/in'), step(2, 5, i % 2 ? 'aa/out' : 'bb/in')])))
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const boxes = (p) => p.evaluate(() => [...document.querySelectorAll('#world > .judge-lbl')].filter((n) => +getComputedStyle(n).opacity > .3).map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
const clash = (L) => L.some((a, i) => L.some((b, j) => j > i && a[0] < b[2] - 2 && b[0] < a[2] - 2 && a[1] < b[3] - 2 && b[1] < a[3] - 2))

const testOne = async () => {
  const p = await open('#isle/aa/in', { over: ONE }); await ready(p); await p.waitForTimeout(1200); await shot(p, 'judge-isle')
  check('步驟島前寫出靠什麼決定', (await p.locator('#world > .judge-lbl').innerText()).includes('第 1 條虛構判斷'))
  await p.locator('#world > .judge-lbl button').click(); await p.waitForTimeout(2200); await shot(p, 'judge-open')
  check('點了打開那條判斷，網址記得住', hashOf(p) === '#sea/uses/aa-1' && /遇到第 1 種情況就這樣做/.test(await note(p)), `${hashOf(p)} ${await note(p)}`)
  await go(p, `#sea/uses/${enc('aa-1/s2')}`, 1800); const n = await note(p)
  check('一次一次：遇到、怎麼選、結果、原文', /兩次差太多/.test(n) && /不採用那一點/.test(n) && /其餘合格/.test(n) && /「不採用該點，其餘合格」/.test(n), n)
  await go(p, `#sea/uses/${enc('aa-1/n1')}`, 1800); check('接下來的那一處說明還沒發生', /還沒發生/.test(await note(p)), await note(p))
  await go(p, '#isle/bb/in', 2500); check('另一群業務的步驟也看得到流過來的判斷', /從「收件」流過來・接下來會用到/.test(await p.locator('#world > .judge-lbl').innerText()))
  await go(p, `#sea/cases/${enc(CASE)}`, 1800); await p.locator('#mind-bars button', { hasText: '一件一件讀' }).click(); await p.waitForTimeout(1500)
  let hit = false; for (let i = 0; i < 12 && !hit; i++) { hit = /這一步靠的是：判斷 1/.test(await note(p)); if (!hit) { await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(700) } }
  check('讀案件的航程時指得出靠的是哪條判斷', hit, await note(p)); await shot(p, 'judge-walk')
  await clean(p, '一條判斷')
}
const testMany = async () => {
  const p = await open('#isle/aa/in', { over: MANY }); await ready(p); await p.waitForTimeout(1500); await shot(p, 'judge-many')
  const L = await boxes(p); check('判斷很多時水面上三條、不疊字、都在畫面內', L.length === 3 && !clash(L) && L.every((b) => b[0] >= 0 && b[1] >= 0 && b[2] <= 1440 && b[3] <= 900), JSON.stringify(L))
  check('排不下的寫在旁邊，一條都不少', (await p.locator('.flt-sec .judge-lbl:visible').count()) === 27, String(await p.locator('.flt-sec .judge-lbl:visible').count()))
  for (const [w, h] of [[1440, 900], [900, 900], [1000, 420], [1440, 900]]) { // 畫面矮，水面放不下三條：放不下的回到旁邊
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(2200); const sea = (await boxes(p)).length, side = await p.locator('.flt-sec .judge-lbl:visible').count()
    check(`${w}×${h} 水面 ${sea} 條、旁邊 ${side} 條，加起來一條都不少`, sea + side === 30)
  }
  await p.locator('.flt-sec .judge-lbl button').last().click(); await p.waitForTimeout(2200); check('旁邊的也點得開', /^#sea\/uses\/aa-\d+$/.test(hashOf(p)), hashOf(p)); await shot(p, 'judge-many-open')
  await go(p, '#isles', 2500); await shot(p, 'judge-isles'); await go(p, '#sea/uses', 2500); await shot(p, 'judge-list')
  await clean(p, '很多判斷')
}
const testPhone = async () => {
  const p = await open('#isle/aa/in', { over: ONE, view: PHONE }); await ready(p); await shot(p, 'judge-phone')
  check('手機寫在說明裡', (await p.locator('.flt-sec .judge-lbl').count()) === 1); await clean(p, '手機')
}
const testNone = async () => {
  const p = await open('#isle/aa/in', {}); await ready(p)
  check('還沒有判斷資料時照舊，不出現空的標題', !/靠什麼決定|還靠這/.test(await text(p)) && (await p.locator('.judge-lbl').count()) === 0); await clean(p, '沒有判斷')
}
await Promise.all([run('一條判斷', testOne), run('很多判斷', testMany), run('手機', testPhone), run('沒有判斷', testNone)])
await finish()
