// 一片海第四批（7.5.0）：東西與地方（案件、做法的內容、人的往來、報告、年輪、目標），用後端格式的虛構資料走一遍。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-things.e2e.mjs
import { at, TODAY, data, T0, CASE, COLD, enc, REP, open, ready, text, shot, hashOf, go, note, tab, seen, keys, clean, check, run, finish } from './fixtures/sea-page.mjs'

const testCases = async () => {
  const p = await open('#dossier'); await ready(p)
  check('舊的卷宗網址進到案件', hashOf(p) === '#sea/cases', hashOf(p)); await shot(p, 'cases')
  await p.locator('#wake-bars button, #mind-bars button', { hasText: '停很久了' }).first().click(); await p.waitForTimeout(900)
  check('篩「停很久了」：船名只剩那幾艘', await seen(p, `cases/${COLD}`) && !(await seen(p, `cases/${CASE}`)))
  await go(p, `#sea/cases/${enc(CASE)}`)
  const s = await note(p)
  check('點開案件：走到哪、跟誰、全部幾件', s.includes(CASE) && /走到哪/.test(s) && /跟誰/.test(s) && /全部 \d+ 件/.test(s), s.slice(0, 200)); await shot(p, 'case')
  check('在動的案件不問結案了沒', !/還在跑/.test(s))
  await tab(p, '全部'); await p.waitForTimeout(200)
  check('全部：列得出每一件', /定版會議/.test(await note(p)) && /簽約/.test(await note(p)))
  await go(p, `#dossier/case/${enc(CASE)}?full`, 1200)
  check('以前的完整卷宗網址也留在海上', hashOf(p) === `#sea/cases/${CASE}` && (await note(p)).includes(CASE), hashOf(p))
  await p.locator('#mind-bars button', { hasText: '一件一件讀' }).click(); await p.waitForTimeout(1800)
  check('一件一件讀：走進去、說得出第幾件', /第 \d+ 件/.test(await note(p)) && hashOf(p).includes('~walk'), `${hashOf(p)} ${await note(p)}`); await shot(p, 'walk')
  const n0 = await note(p); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900); check('左鍵換到前一件', (await note(p)) !== n0 && /第 \d+ 件/.test(await note(p)))
  await p.goBack(); await p.waitForTimeout(1500)
  await go(p, `#sea/cases/${enc(`${CASE}/E0`)}`)
  check('點航跡上的一件事', /定版會議/.test(await note(p)), (await note(p)).slice(0, 120))
  await go(p, `#sea/cases/${enc(COLD)}`)
  await p.locator('#thing-note button', { hasText: '還在跑' }).click(); await p.waitForTimeout(500)
  check('停很久的案件可以說還在跑，有送出去', p.posts.some((x) => /case-status/.test(x) && x.includes(COLD) && x.includes('active')) && /已記下還在跑/.test(await note(p)), p.posts.join('|'))
  await clean(p, '案件')
}

const testKnowPeople = async () => {
  const p = await open(`#knowledge/${T0.id}`); await ready(p)
  check('舊的知識頁網址進到那顆星', hashOf(p) === `#sea/stars/${T0.id}`, hashOf(p))
  check('做法打開看得到分頁', (await p.locator('#thing-note .tn-tabs button').count()) >= 2, await note(p)); await shot(p, 'star')
  const stops = (await keys(p, `stars/${T0.id}/`)).map((k) => k.split('/').pop())
  { const c = await open(`#sea/stars/${T0.id}/in`); await ready(c); await c.waitForTimeout(1500); check('直接打開做法的某一步：網址留著', hashOf(c) === `#sea/stars/${T0.id}/in` && /甲業務|收件/.test(await note(c)), `${hashOf(c)} ${await note(c)}`); await clean(c, '直接開某一步') }
  check('做法走過的步驟，名字在自己的島上', stops.includes('in') && stops.includes('out'), stops.join('、'))
  {
    await go(p, `#sea/stars/${T0.id}/~text`)
    for (let i = 0; i < 12 && !(await p.locator('#thing-note button', { hasText: '這句不對' }).count()); i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(350) }
    await p.locator('#thing-note button', { hasText: '這句不對' }).click(); await p.waitForTimeout(500)
    check('這句不對：送出並記著', p.posts.some((x) => /knowledge|correction/.test(x) && x.includes('wrong')) && /你說這句不對/.test(await note(p)), p.posts.join('|') + (await note(p)))
  }
  await go(p, `#sea/stars/${T0.id}`); await tab(p, '照步驟'); await p.waitForTimeout(200)
  check('剛說不對的那句，在清單裡也劃掉', (await p.locator('#thing-note .is-wrong').count()) === 1)
  await go(p, `#sea/stars/${T0.id}/step-0`); check('以前指到某一句的網址：到那份做法', hashOf(p) === `#sea/stars/${T0.id}`, hashOf(p))
  await go(p, `#knowledge/${T0.id}?full`)
  check('以前的完整知識頁網址也留在海上', hashOf(p) === `#sea/stars/${T0.id}` && await p.locator('.sea-root').isVisible(), hashOf(p))
  await go(p, `#dossier/person/${enc('阿明')}`, 2500)
  const s = await note(p)
  check('人的往來：最近幾次、常常還有誰', hashOf(p) === '#sea/people/阿明' && /最近/.test(s) && /常常還有誰/.test(s), `${hashOf(p)} ${s.slice(0, 200)}`); await shot(p, 'person')
  await go(p, `#sea/people/${enc('小傑')}`, 2500)
  check('海上沒有燈的人：用找的，不離開海', /^#sea\/find\/小傑/.test(hashOf(p)) && /小傑/.test(await note(p)), `${hashOf(p)} ${await note(p)}`)
  await clean(p, '做法與人')
}

const testReportsYearSun = async () => {
  const p = await open('#past/reports'); await ready(p)
  check('報告在海上', hashOf(p) === '#sea/reports' && (await keys(p, 'reports/')).length >= 5, hashOf(p)); await shot(p, 'reports')
  await go(p, `#sea/reports/${enc(REP.path)}`)
  await p.locator('#thing-note button', { hasText: '打開來讀' }).click(); await p.waitForTimeout(3000)
  check('報告打開來讀：內容在水上，不開別的頁', hashOf(p).includes('~read') && /第 1 段/.test(await note(p)), `${hashOf(p)} ${await note(p)}`); await shot(p, 'read')
  await go(p, '#year')
  check('年輪', hashOf(p) === '#sea/year' && (await p.locator('[data-level=ring]').count()) === 1, hashOf(p)); await shot(p, 'year')
  await go(p, `#sea/year/${TODAY.slice(0, 7)}`)
  check('點一個月有說明', (await note(p)).length > 10, await note(p))
  await go(p, '#future', 2200)
  const s = await note(p)
  check('目標以日蝕呈現，講得出幾件往這裡走', hashOf(p) === '#sea/sun' && /把時間自主權拉回自己手上/.test(s) && /最近 6 件事裡，3 件往這裡走/.test(s), s.slice(0, 200)); await shot(p, 'sun')
  const way = (await keys(p, 'sun/G-01/')).find((k) => !k.endsWith('/core'))
  await go(p, `#sea/sun/${enc(way.slice(4))}`)
  await p.locator('#thing-note button', { hasText: '不是這樣' }).click(); await p.waitForTimeout(500)
  check('依據說「不是這樣」有送出', p.posts.some((x) => /goals\/verdicts/.test(x) && x.includes('"no"')), p.posts.join('|'))
  await go(p, '#sea/sun/G-01')
  await tab(p, '改一改').catch(() => {})
  await p.locator('#thing-note button', { hasText: '改這句話' }).click(); await p.fill('#ink textarea', '把早上留給自己'); await p.keyboard.press('Enter'); await p.waitForTimeout(900)
  check('目標就地改寫', p.posts.some((x) => x.includes('把早上留給自己')) && (await note(p)).includes('把早上留給自己'), `${p.posts.join('|')} ${await note(p)}`)
  await clean(p, '報告、年輪、目標')
}

const testLate = async () => {
  const p = await open(`#sea/cases/${enc(CASE)}`, { late: 2500 }); await ready(p)
  await p.waitForFunction((n) => document.querySelector('#thing-note')?.innerText.includes(n), CASE, { timeout: 9000 }).catch(() => {})
  check('資料晚到：接回原本要看的那一件', hashOf(p) === `#sea/cases/${CASE}` && (await note(p)).includes(CASE), hashOf(p))
  await clean(p, '資料晚到')
  const q = await open(`#sea/cases/${enc(CASE)}`, { late: 2500 }); await ready(q)
  await q.locator('#places button[data-place=ideas]').click(); await q.waitForTimeout(3500)
  check('等的時候自己走開了：不拉回來', hashOf(q) === '#sea/ideas', hashOf(q)); await clean(q, '走開')
  const f = await open(`#sea/cases/${enc(COLD)}`, { fail: 500 }); await ready(f)
  await f.locator('#thing-note button', { hasText: '結案了' }).click(); await f.waitForTimeout(600)
  check('送不出去要說，不能假裝成功', !/已記成結案/.test(await note(f)) && (await f.locator('#thing-note button', { hasText: '結案了' }).count()) > 0, await note(f)); await clean(f, '送出失敗')
}

const testGoals = async () => {
  const p = await open('#future', { over: { '/api/goals': { goals: [] } } }); await ready(p); await p.waitForTimeout(1200)
  check('沒有目標：說得出來，也有地方寫', /現在沒有進行中的目標/.test(await note(p)), await note(p)); await shot(p, 'sun-none')
  await p.locator('#thing-note button', { hasText: '寫下一個目標' }).click(); await p.waitForTimeout(1200)
check('寫下一個目標：就在海上寫', await p.locator('#ink textarea').isVisible() && hashOf(p) === '#sea/sun', hashOf(p)); await clean(p, '沒有目標')
  const q = await open('#future', { over: { '/api/goals': 500 } }); await ready(q); await q.waitForTimeout(1200)
  check('目標讀不到：不叫人寫第一個', !/寫下一個目標/.test(await note(q)) && /暫時讀不到/.test(await note(q)), await note(q)); await clean(q, '目標讀不到')
  const e = await open(`#sea/cases/${enc(`${CASE}/E0`)}`, { over: { '/api/hermes-doc/event/E0': 500 } }); await ready(e); await e.waitForTimeout(1200)
  check('原文讀不到：當下就說', /原文暫時讀不到/.test(await note(e)), await note(e)); await clean(e, '原文讀不到')
}

const testPhoneText = async () => {
  const p = await open('#sea/year', { view: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.5 } }); await ready(p); await shot(p, 'm-year')
  check('手機：年輪十二個月不被裁掉', await p.evaluate(() => { const L = __chart.things().filter((t) => /^year\/\d{4}-\d\d$/.test(t.key)); return L.length >= 3 && L.every((t) => t.box.left >= 0 && t.box.right <= innerWidth) }))
  for (const h of ['#sea/cases', '#sea/reports', '#sea/sun', `#sea/cases/${enc(CASE)}`]) { await go(p, h, 1300); check(`手機 ${decodeURIComponent(h)}：不會左右捲`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) }
  await clean(p, '手機')
  const q = await open('#sea/cases'); await ready(q)
  await q.locator('button', { hasText: '用文字看' }).click(); await q.waitForTimeout(500)
  for (const [h, re] of [['#sea/cases', /圖資系統更新/], ['#sea/reports', new RegExp(REP.title.slice(0, 5))], ['#sea/year', /平均/], ['#sea/sun', /虛構的一件事 1/], ['#sea/stars', /控制點怎麼挑/]]) { await go(q, h, 700); check(`文字版 ${h}`, re.test(await text(q)), (await text(q)).slice(0, 160)) }
  await clean(q, '文字版')
}

const testFallback = async () => {
  await Promise.all([['#sea/cases', /全部案件|案件・文字版/], [`#dossier/case/${enc(CASE)}`, /全部經過/], [`#knowledge/${T0.id}`, /來源|怎麼做/], ['#past/reports', /報告・文字版/], ['#year', /年輪・文字版/], ['#goal/G-01', /把時間自主權/]].map(async ([h, re], i) => {
    const p = await open(h, i % 2 ? { nogl: true } : { sea: false }); await p.waitForTimeout(2500)
    if (i % 2) check(`沒有立體繪圖：${h} 用文字讀得到`, re.test(await p.locator('#text-view').innerText()) && !p.errors.length, p.errors.join('|'))
    else check(`沒有海圖：${h} 說清楚，可以再試`, await p.getByTestId('sea-down').isVisible() && !p.errors.length, p.errors.join('|'))
    await p.context().close()
  }))
}

await Promise.all([run('案件', testCases), run('做法與人', testKnowPeople), run('報告年輪目標', testReportsYearSun), run('晚到', testLate), run('手機文字', testPhoneText), run('目標空的', testGoals), run('退路', testFallback)])
await finish()
