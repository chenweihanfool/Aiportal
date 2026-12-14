import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { apiSearch, apiSearchLog, apiSearchPreview } from './omniSearchApi'
import { apiFetchHermesGraph } from './hermesGraphApi'
import { buildIndex } from './graphInsights'
import { apiFetchTopicsData } from './statsApi'
import { apiFetchTrips } from './tripsApi'
import { HitCard } from './SearchCards'
import { threadDots } from './insightModel'
import { SearchOverview, type DateFilter } from './SearchOverview'
import { cardModel, taipeiYm, type CardCtx, type CardModel } from './searchViz'
import {
  KIND_ORDER, PREFIX_HINTS, addRecent, commandAnswer, exactShortcut, filterCommands, flattenHits, isAbandoned, isRepoListQuery, kindLabel, loadRecent, logKey, moveIndex,
  keepKnownTools, openAction, parseQuery, quickAnswer, recentRepoHits, saveRecent, shouldLog, type OmniCommand, type OpenAction, type PreviewRelated, type SearchKind, type SearchResponse,
} from './omniSearchModel'
import { apiFetchRepos, type RepoItem } from './repoApi'
import { apiFetchTemplateFile, saveBlob } from './templateApi'
import { dossierHref } from './dossier'
import { InsightHit, Marked, OmniSearchReader, type PreviewState, type ReaderItem } from './OmniSearchReader'
import { shouldFocusSearch } from './searchHotkey'
import type { SiteData } from './portalApi'
import { goto, useRestorable } from './navBack'

// 首頁最上方「一個框搜全部」（2.86.0，取代原本的指令面板）。純邏輯在 omniSearch.ts、網路在 omniSearchApi.ts、閱讀面板在 OmniSearchReader.tsx。

const DEBOUNCE_MS = 250

type Status = 'idle' | 'loading' | 'error' | 'offline' | 'ok'

interface Session { q: string; kind: SearchKind | null; total: number; shownAt: number; clicked: boolean }

function reducedMotion(): boolean {
  try { return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/** 打字機效果：減少動態時直接顯示全文 */
function useTypewriter(text: string): string {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (reducedMotion()) { setN(text.length); return }
    setN(0)
    let i = 0
    const t = setInterval(() => { i += 1; setN(i); if (i >= text.length) clearInterval(t) }, 14)
    return () => clearInterval(t)
  }, [text])
  return text.slice(0, n)
}

function glow(e: ReactMouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

export function OmniSearch({ pw, sites, onSelectSite, onOpenIdeas, onOpenChat, onRequestUnlock, seed, compact }: {
  /** 管理密碼；null＝未解鎖 */
  pw: string | null
  sites: SiteData[]
  onSelectSite: (site: SiteData) => void
  onOpenIdeas: () => void
  /** 打開 HERMES 對話；帶 text 時一併放進輸入框 */
  onOpenChat: (text?: string) => void
  onRequestUnlock: () => void
  /** 外部帶入搜尋詞（STATUS 的「最近」小籤）：n 每次加 1 就把 q 放進搜尋框並執行搜尋 */
  seed?: { q: string; n: number }
  /** 3.10.0：頂欄的一行搜尋列——不畫大標題／脈動，模式、最近、即答、結果都收進浮層，聚焦或有字才展開 */
  compact?: boolean
}) {
  const [raw, setRaw] = useRestorable<string>('omni.q', '')
  const [focused, setFocused] = useState(false)
  // compact：點到搜尋列與浮層以外的地方就收起（有字時光 blur 不夠，浮層會因「正在搜尋」繼續開著）
  const [dismissed, setDismissed] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [rawResp, setRawResp] = useState<SearchResponse | null>(null)
  const [sel, setSel] = useState(0)
  const [detour, setDetour] = useState<PreviewRelated | null>(null)
  const [prev, setPrev] = useState<PreviewState | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [pulse, setPulse] = useState(0)
  const [recent, setRecent] = useState<string[]>(() => loadRecent())
  // 總覽條的篩選（類別、月份）；key 對不上目前的搜尋詞＝已失效（詞一改就自動清掉）
  const [flt, setFlt] = useState<{ key: string; kind: SearchKind | null; date: DateFilter | null }>({ key: '', kind: null, date: null })
  const [listState, setListState] = useState<{ key: string; resp: SearchResponse } | null>(null)
  const [ctx, setCtx] = useState<CardCtx | null>(null)
  // 倉庫列表（>倉庫）：同一個元件生命週期只抓一次；失敗時下次再進入可以重試
  const [repoList, setRepoList] = useState<RepoItem[] | null>(null)
  const [repoState, setRepoState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')

  const rootRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const session = useRef<Session | null>(null)
  const lastLogKey = useRef<string | null>(null)
  const interacted = useRef(false)
  const lastQKey = useRef('')
  // compact 的鍵盤：Escape 要知道目前輸入內容與浮層是否開著（事件監聽只註冊一次，靠 ref 讀最新值）
  const rawRef = useRef(raw)
  rawRef.current = raw
  const openRef = useRef(false)
  const ctxStarted = useRef(false)
  const repoStarted = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const pwRef = useRef(pw)
  pwRef.current = pw
  const sitesRef = useRef(sites)
  sitesRef.current = sites

  // 外部帶入（seed.n 變了才動作；同一個詞連點兩次 n 也會變）
  useEffect(() => {
    if (!seed || seed.n <= 0) return
    setRaw(seed.q)
    setDismissed(false)
    inputRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.n])

  const parsed = useMemo(() => parseQuery(raw), [raw])
  const repoMode = parsed.mode === 'command' && isRepoListQuery(parsed.q)
  const searchQ = parsed.mode === 'search' ? parsed.q : ''
  const searchKind = parsed.mode === 'search' ? parsed.kind : null
  const cmds: OmniCommand[] = useMemo(() => (parsed.mode === 'command' ? filterCommands(parsed.q) : []), [parsed])
  const repoHits = useMemo(() => (repoList ? recentRepoHits(repoList) : []), [repoList])

  // 進入「>倉庫」時抓一次清單；抓到了就一路沿用，失敗則下次再進入時重試
  useEffect(() => {
    if (!repoMode || !pw || repoList !== null || repoStarted.current) return
    repoStarted.current = true
    setRepoState('loading')
    apiFetchRepos(pw)
      .then((d) => { if (mounted.current) { setRepoList(d.repos); setRepoState('ok') } })
      .catch(() => { if (mounted.current) { repoStarted.current = false; setRepoState('error') } })
  }, [repoMode, pw, repoList])
  // 存的是原始回應；工具只留 sites 認識的。sites 還沒載完（空陣列）時先不濾，
  // 等 sites 到了再依它重算——否則回應比清單先到，工具會被整組濾掉且不會補回。
  const knownToolIds = useMemo(() => new Set(sites.map((x) => String(x.id))), [sites])
  const resp = useMemo(
    () => (rawResp === null || knownToolIds.size === 0 ? rawResp : keepKnownTools(rawResp, knownToolIds)),
    [rawResp, knownToolIds],
  )
  const fkey = `${searchKind ?? ''}|${searchQ}`
  const kindFilter = flt.key === fkey ? flt.kind : null
  const dateFilter = flt.key === fkey ? flt.date : null
  const dateType = dateFilter?.type ?? null
  const dateYm = dateFilter?.ym ?? null
  const listKey = `${fkey}|${dateType ?? ''}:${dateYm ?? ''}|${kindFilter ?? ''}`
  const listResp = useMemo(
    () => (listState === null || listState.key !== listKey ? null : knownToolIds.size === 0 ? listState.resp : keepKnownTools(listState.resp, knownToolIds)),
    [listState, listKey, knownToolIds],
  )
  // 選了類別：列表用另打的 kind 查詢（limit 20）；還沒回來先用基本查詢裡那一類
  const groups = useMemo(
    () => (kindFilter ? (listResp?.groups ?? (resp?.groups ?? []).filter((g) => g.kind === kindFilter)) : (resp?.groups ?? [])),
    [kindFilter, listResp, resp],
  )
  const flat = useMemo(() => flattenHits(groups), [groups])
  const models = useMemo(() => {
    const m = new Map<string, CardModel>()
    if (ctx) for (const h of flat) m.set(`${h.kind}:${h.id}`, cardModel(h, ctx))
    return m
  }, [flat, ctx])
  // 心得結果卡的脈絡迷你時間線：同 thread 在目前結果中可見的心得
  const insightHits = useMemo(
    () => flat.filter((h) => h.kind === 'insight').map((h) => ({ id: h.id, date: h.meta && 'date' in h.meta ? h.meta.date : h.date, meta: h.meta && 'thread' in h.meta ? h.meta : undefined })),
    [flat],
  )
  const hitsLen = repoMode ? repoHits.length : parsed.mode === 'command' ? cmds.length : status === 'ok' ? flat.length : 0

  // ── 紀錄（F10）──
  const flushAbandon = useCallback(() => {
    const s = session.current
    session.current = null
    const p = pwRef.current
    if (!s || !p || !isAbandoned(s.shownAt, Date.now(), s.clicked)) return
    const key = logKey(s.q, null, null)
    if (!shouldLog(lastLogKey.current, key)) return
    lastLogKey.current = key
    void apiSearchLog(p, { q: s.q, kind: s.kind, total: s.total, clickedKind: null, clickedId: null })
  }, [])
  useEffect(() => () => flushAbandon(), [flushAbandon])

  // ── 搜尋（F3）：停止輸入 250ms 後才打，新查詢取消舊請求 ──
  useEffect(() => {
    flushAbandon()
    if (lastQKey.current !== fkey) { interacted.current = false; lastQKey.current = fkey }
    setDetour(null)
    setExpanded(false)
    if (!searchQ || !pw) { setStatus('idle'); setRawResp(null); setSel(0); return }
    setStatus('loading')
    const ctl = new AbortController()
    const t = setTimeout(() => {
      setPulse((n) => n + 1)
      apiSearch(pw, searchQ, searchKind, ctl.signal, dateType === 'month' ? { month: dateYm ?? undefined } : dateType === 'before' ? { before: dateYm ?? undefined } : {})
        .then((r) => {
          if (ctl.signal.aborted) return
          if (r === null) { setStatus('offline'); setRawResp(null); return }
          setRawResp(r)
          setStatus('ok')
          // 先照「當下」的 sites 推導一次（sites 未到＝原樣不濾）；之後 sites 到了，
          // 畫面會用 useMemo 重算，不必重打 API。
          const known = new Set(sitesRef.current.map((x) => String(x.id)))
          const shown = known.size === 0 ? r : keepKnownTools(r, known)
          setSel(shown.groups.length > 0 ? 0 : -1)
          session.current = { q: searchQ, kind: searchKind, total: shown.total, shownAt: Date.now(), clicked: interacted.current }
        })
        .catch(() => { if (!ctl.signal.aborted) setStatus('error') })
    }, DEBOUNCE_MS)
    return () => { clearTimeout(t); ctl.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pw, searchQ, searchKind, dateType, dateYm, flushAbandon])

  // 選了類別：另打 kind 查詢取列表（含月份篩選）
  useEffect(() => {
    if (!kindFilter || !pw || !searchQ) { setListState(null); return }
    const ctl = new AbortController()
    const opts = { limit: 20, ...(dateType === 'month' ? { month: dateYm ?? undefined } : dateType === 'before' ? { before: dateYm ?? undefined } : {}) }
    apiSearch(pw, searchQ, kindFilter, ctl.signal, opts)
      .then((r) => { if (!ctl.signal.aborted) setListState(r ? { key: listKey, resp: r } : null) })
      .catch(() => { if (!ctl.signal.aborted) setListState(null) })
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pw, searchQ, kindFilter, dateType, dateYm])

  // 視覺卡要的資料：第一次有結果時抓一次，抓不到就維持文字列
  const hasResults = status === 'ok' && (resp?.total ?? 0) > 0
  useEffect(() => {
    if (!hasResults || !pw || ctxStarted.current) return
    ctxStarted.current = true
    void Promise.allSettled([apiFetchHermesGraph(pw), apiFetchTopicsData(pw), apiFetchTrips(pw)]).then(([g, t, r]) => {
      if (!mounted.current) return
      let index = null
      try { if (g.status === 'fulfilled' && g.value.graph) index = buildIndex(g.value.graph) } catch { index = null }
      const topics = t.status === 'fulfilled' ? (t.value.value?.topics ?? null) : null
      const trips = r.status === 'fulfilled' && !r.value.sample ? r.value.trips : null
      setCtx({ index, topics, trips })
    })
  }, [hasResults, pw])

  // 指令模式：過濾字變了就選回第一個
  useEffect(() => { if (parsed.mode === 'command') setSel(0) }, [parsed.mode, parsed.mode === 'command' ? parsed.q : ''])

  // ── 目前選中的那一筆（脈絡圖跳過去的那筆優先）──
  const cur: ReaderItem | null = detour ?? (
    repoMode ? (repoState === 'ok' && sel >= 0 ? repoHits[sel] ?? null : null)
      : parsed.mode === 'search' && status === 'ok' && sel >= 0 ? flat[sel] ?? null : null
  )
  // 範本命中多帶家族名（flat 的 hit 才有 meta；脈絡圖跳過去的 detour 沒有）
  const curItem: ReaderItem | null = cur && cur.kind === 'template'
    ? { kind: cur.kind, id: cur.id, title: cur.title, family: (flat.find((h) => h.kind === 'template' && h.id === cur.id)?.meta as { family?: string } | undefined)?.family }
    : cur
  const curKind = cur?.kind
  const curId = cur?.id
  useEffect(() => { setExpanded(false) }, [curKind, curId])
  useEffect(() => {
    // 範本沒有預覽端點：閱讀面板改顯示 TemplateAnswer（下載＋方法路線）；清單卡片上的 ⬇ 保留。
    if (!curKind || !curId || !pw || curKind === 'template') { setPrev(null); return }
    const ctl = new AbortController()
    setPrev({ kind: curKind, id: curId, state: 'loading', data: null })
    apiSearchPreview(pw, curKind, curId, ctl.signal)
      .then((d) => { if (!ctl.signal.aborted) setPrev({ kind: curKind, id: curId, state: d ? 'ok' : 'missing', data: d }) })
      .catch(() => { if (!ctl.signal.aborted) setPrev({ kind: curKind, id: curId, state: 'error', data: null }) })
    return () => ctl.abort()
  }, [pw, curKind, curId])

  useEffect(() => { document.getElementById(`om-opt-${sel}`)?.scrollIntoView({ block: 'nearest' }) }, [sel])

  // ── Ctrl/⌘+K（F6、F13）；compact 的 `/`（3.10.0）與 Escape 收起 ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        // compact 時搜尋列在固定頂欄，不必捲進視野
        if (!compact) rootRef.current?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
        inputRef.current?.focus()
        inputRef.current?.select()
        return
      }
      if (!compact) return
      if (shouldFocusSearch(e)) {
        // 搜尋列被全螢幕頁（面向頁、年度回顧的覆蓋層）蓋住時不攔，免得字打進看不見的輸入框
        const r = inputRef.current?.getBoundingClientRect()
        const top = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
        if (!top || !rootRef.current?.contains(top)) return
        e.preventDefault()
        setDismissed(false)
        inputRef.current?.focus()
        return
      }
      // Escape：先清空輸入（若有字），再按一次收起並 blur
      if (e.key === 'Escape' && openRef.current) {
        if (rawRef.current !== '') { setRaw(''); setDismissed(false); inputRef.current?.focus() }
        else { setDismissed(true); setFocused(false); inputRef.current?.blur() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [compact])

  // compact：點搜尋列與浮層以外的地方就收起
  useEffect(() => {
    if (!compact) return
    const onDown = (e: PointerEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return
      setDismissed(true)
      setFocused(false)
      inputRef.current?.blur()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [compact])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 2600)
    return () => clearTimeout(t)
  }, [notice])

  // ── 開啟（F8、F10、F11）──
  /** 倉庫網址：先看畫面上那一筆 hit 的 meta.url，沒有再看同一筆的預覽 */
  const repoUrlFor = (id: string): string | null => {
    const h = flat.find((x) => x.kind === 'repo' && x.id === id) ?? repoHits.find((x) => x.kind === 'repo' && x.id === id)
    if (h?.meta && 'url' in h.meta && h.meta.url) return h.meta.url
    const pv = prev
    if (pv && pv.kind === 'repo' && pv.id === id && pv.state === 'ok' && pv.data?.url) return pv.data.url
    return null
  }
  const run = (a: OpenAction, q: string) => {
    switch (a.type) {
      case 'hash': goto(a.hash); break
      case 'ideas': onOpenIdeas(); break
      case 'chat': onOpenChat(q || undefined); break
      case 'tool': {
        // sites 裡沒有這個工具（清單尚未載入或已被撤掉）只顯示提示，不開空白頁
        const site = sites.find((s) => String(s.id) === a.id)
        if (site) onSelectSite(site)
        else setNotice('找不到這個工具連結')
        break
      }
      case 'expand': setExpanded((v) => !v); break
      case 'report': document.getElementById('om-report')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); break
      case 'dossier': goto(dossierHref(a.kind, a.name)); break
      case 'repo': {
        const url = repoUrlFor(a.id)
        if (url) window.open(url, '_blank', 'noopener,noreferrer')
        else setNotice('找不到這個倉庫的連結')
        break
      }
      case 'repoList': setRaw('>倉庫'); break
      case 'templateDownload': {
        if (!pw) { setNotice('解鎖後才能下載範本'); break }
        void apiFetchTemplateFile(pw, a.id).then((r) => {
          if (r.ok) saveBlob(r.blob, r.filename ?? '範本')
          else setNotice(r.message)
        })
        break
      }
    }
  }
  const openItem = (h: ReaderItem) => {
    const s = session.current
    if (s && pw) {
      const key = logKey(s.q, h.kind, h.id)
      if (shouldLog(lastLogKey.current, key)) {
        lastLogKey.current = key
        void apiSearchLog(pw, { q: s.q, kind: s.kind, total: s.total, clickedKind: h.kind, clickedId: h.id })
      }
      s.clicked = true
      const next = addRecent(recent, raw.trim())
      setRecent(next)
      saveRecent(next)
    }
    run(openAction(h.kind, h.id), '')
  }
  const runCommand = (c: OmniCommand) => run(c.action, '')
  /** 倉庫列表的 Enter：直接開 GitHub（不記搜尋紀錄、不加最近找過） */
  const openRepo = (h: ReaderItem) => run(openAction('repo', h.id), '')

  const pick = (i: number) => { setDetour(null); setSel(i) }
  const jump = (r: PreviewRelated) => {
    const i = flat.findIndex((h) => h.kind === r.kind && h.id === r.id)
    if (i >= 0) pick(i)
    else setDetour(r)
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (hitsLen === 0) return
      e.preventDefault()
      setDetour(null)
      setSel((s) => moveIndex(s, e.key === 'ArrowDown' ? 1 : -1, hitsLen))
    } else if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing) return
      if (repoMode) { if (cur) { e.preventDefault(); openRepo(cur) } }
      else if (parsed.mode === 'command') { const c = cmds[sel >= 0 ? sel : 0]; if (c) { e.preventDefault(); runCommand(c) } }
      else if (cur) { e.preventDefault(); openItem(cur) }
    } else if (e.key === 'Escape' && !compact) {
      // compact 的 Escape 交給視窗層監聽（要分「清空」與「收起」兩段）
      setRaw('')
    }
  }

  const startWith = (text: string) => { setRaw(text); inputRef.current?.focus() }
  // 精簡版浮層只在輸入框聚焦時顯示：按下時若讓輸入框失焦，浮層會先收起、click 送不到按鈕
  const keepFocus = (e: ReactMouseEvent) => e.preventDefault()

  // 點總覽條算互動：不要被當成「沒點開」記放棄
  const touch = () => { interacted.current = true; if (session.current) session.current.clicked = true }
  const pickKind = (k: SearchKind | null) => {
    touch(); setDetour(null); setSel(0)
    setFlt((f) => ({ key: fkey, kind: k, date: f.key === fkey ? f.date : null }))
  }
  const pickDate = (d: DateFilter | null) => {
    touch(); setDetour(null)
    setFlt((f) => ({ key: fkey, date: d, kind: f.key === fkey ? f.kind : null }))
  }

  // ── 顯示用文字 ──
  const noResult = parsed.mode === 'search' && status === 'ok' && flat.length === 0
  const filtering = kindFilter !== null || dateFilter !== null
  const repoAnswer = !repoMode ? null
    : !pw ? ''
    : repoState === 'ok' ? (repoHits.length > 0 ? `最近更新的 ${repoHits.length} 個倉庫　↑↓ 選擇、Enter 在 GitHub 開啟` : '')
    : repoState === 'error' ? ''
    : '載入倉庫中…'
  const answer =
    parsed.mode === 'empty' ? ''
    : repoAnswer !== null ? repoAnswer
    : parsed.mode === 'command' ? commandAnswer(cmds)
    : !pw ? ''
    : status === 'loading' ? '搜尋中…'
    : status === 'error' ? '搜尋暫時失敗，稍後再試。'
    : status === 'offline' ? '搜尋服務還沒上線'
    : status === 'ok' ? quickAnswer(resp?.best ?? null)
    : ''
  const shown = useTypewriter(answer)
  const busy = status === 'loading' && resp !== null
  const showOverview = parsed.mode === 'search' && (status === 'ok' || busy) && !!resp && (resp.total > 0 || filtering)
  const searching = parsed.mode !== 'empty'
  const locked = !pw && parsed.mode !== 'command'
  const showLockNote = locked && (focused || searching)
  const showPanel = searching && (parsed.mode === 'command' || !!pw)
  // compact：浮層在「輸入框聚焦」或「有字（正在搜尋）」時開；點外面收起後即使有字也不再冒出
  const popOpen = !!compact && !dismissed && (focused || searching)
  openRef.current = popOpen

  const ask = (
    <div className={`om-ask${focused ? ' om-focus' : ''}`}>
      <div className="om-in">
        <span className="om-pfx" aria-hidden="true">{parsed.prefix ?? '⌕'}</span>
        <input
          ref={inputRef} type="text" value={raw} autoComplete="off" spellCheck={false}
          aria-label="搜尋全部：人、案件、知識、原文、想法、地點、倉庫、工具"
          role="combobox" aria-expanded={showPanel && hitsLen > 0} aria-controls="om-listbox" aria-autocomplete="list"
          aria-activedescendant={showPanel && hitsLen > 0 && sel >= 0 ? `om-opt-${sel}` : undefined}
          placeholder={compact ? '給我 XX 範本／搜尋…' : '找人、案件、知識、原文、想法、地點、倉庫、工具…'}
          onChange={(e) => { setDismissed(false); setRaw(e.target.value) }} onKeyDown={onKeyDown}
          onFocus={() => { setFocused(true); setDismissed(false) }} onBlur={() => setFocused(false)}
        />
        <kbd aria-hidden="true">{compact ? '/' : 'Ctrl K'}</kbd>
      </div>
    </div>
  )

  const lockNote = showLockNote && (
    <p className="om-lock" role="status">
      🔒 解鎖後可搜尋知識庫（<b>&gt;</b> 指令不用解鎖）
      <button type="button" className="om-gh" onClick={onRequestUnlock}>解鎖</button>
    </p>
  )

  const browse = !searching && (
    <>
      <div className="om-modes">
        {PREFIX_HINTS.map((m) => (
          <button key={m.prefix} type="button" className="om-mode" onMouseDown={keepFocus} onClick={() => startWith(m.prefix)}><b>{m.prefix}</b>{m.label}</button>
        ))}
      </div>
      {recent.length > 0 && (
        <div className="om-recent" aria-label="最近找過">
          <span className="om-lb">最近找過</span>
          {recent.map((r) => <button key={r} type="button" className="om-chip" onMouseDown={keepFocus} onClick={() => startWith(r)}>{r}</button>)}
        </div>
      )}
    </>
  )

  const guess = (
    <div className="om-guess" aria-live="polite" hidden={!searching || answer === ''}>
      <span className="om-lb">即答</span>
      <span className="om-ans">{shown}</span>
      <span className="om-caret" aria-hidden="true" />
    </div>
  )
  // 5.2.0：一般搜尋輸入剛好是某個入口的名字（報告、想法庫、卷宗…）→ 搜尋框下方多一個捷徑，不改 Enter 的行為
  const shortcut = parsed.mode === 'search' && parsed.prefix === null ? exactShortcut(parsed.q) : null // @人、#案 這類限定搜尋不給捷徑
  const shortcutRow = shortcut && (
    <div className="om-guess om-shortcut" data-testid="om-shortcut">
      <span className="om-lb">捷徑</span>
      <button type="button" className="om-chip" onMouseDown={keepFocus} onClick={() => runCommand(shortcut)}>↪ 開啟{shortcut.label}</button>
      <span className="m-dim" style={{ fontSize: '0.78rem' }}>{shortcut.hint}</span>
    </div>
  )
  const toast = notice && <div className="om-toast" role="status">{notice}</div>

  let idx = -1
  const results = showPanel && (
        <div className={`om-results${parsed.mode === 'command' && !repoMode ? ' om-results-cmd' : ''}`}>
          <div className={`om-panel om-rs${busy ? ' om-busy' : ''}`} onMouseMove={glow}>
            {showOverview && resp && (
              <SearchOverview resp={resp} kindFilter={kindFilter} date={dateFilter} todayYm={taipeiYm()} onKind={pickKind} onDate={pickDate} />
            )}
            <div id="om-listbox" role="listbox" aria-label={repoMode ? '倉庫' : parsed.mode === 'command' ? '指令' : '搜尋結果'}>
              {repoMode && !pw && (
                <p className="om-lock">🔒 解鎖後可列出倉庫 <button type="button" className="om-gh" onClick={onRequestUnlock}>解鎖</button></p>
              )}
              {repoMode && pw && (repoState === 'idle' || repoState === 'loading') && <div className="om-none">載入倉庫中…</div>}
              {repoMode && pw && repoState === 'error' && <div className="om-none">倉庫清單暫時讀不到</div>}
              {repoMode && pw && repoState === 'ok' && repoHits.length === 0 && <div className="om-none">沒有倉庫</div>}
              {repoMode && pw && repoState === 'ok' && repoHits.length > 0 && (
                <div role="group" aria-label="最近更新的倉庫">
                  <div className="om-grp" aria-hidden="true"><span className="om-lb">最近更新的倉庫</span><span className="om-lb">{repoHits.length}</span></div>
                  {repoHits.map((h, i) => (
                    <HitCard key={`repo:${h.id}`} hit={h} i={i} on={!detour && i === sel} q="" model={cardModel(h, ctx ?? { index: null, topics: null, trips: null })} onPick={pick} onSearch={startWith} />
                  ))}
                </div>
              )}
              {parsed.mode === 'command' && !repoMode && cmds.length === 0 && <div className="om-none">沒有符合的指令</div>}
              {parsed.mode === 'command' && !repoMode && cmds.map((c, i) => (
                <div key={c.id} id={`om-opt-${i}`} role="option" aria-selected={i === sel} className={`om-hit${i === sel ? ' om-on' : ''}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }} onClick={() => { setSel(i); runCommand(c) }}>
                  <span className="om-kd">指令</span>
                  <span><div className="om-t">{c.label}</div><div className="om-s">{c.hint}</div></span>
                </div>
              ))}
              {parsed.mode === 'search' && status === 'loading' && !resp && <div className="om-none" role="presentation">搜尋中…</div>}
              {parsed.mode === 'search' && status === 'error' && <div className="om-none" role="presentation">搜尋暫時失敗，稍後再試。</div>}
              {parsed.mode === 'search' && status === 'offline' && <div className="om-none" role="presentation">搜尋服務還沒上線</div>}
              {noResult && filtering && <div className="om-none" role="presentation">這個篩選沒有結果，按上面的「全部」取消篩選。</div>}
              {noResult && !filtering && (
                <div className="om-none" role="presentation">
                  知識庫裡沒有「{searchQ}」<br />
                  <span className="om-lb">已記下這次查無結果</span><br /><br />
                  <button type="button" className="om-cta" onClick={() => onOpenChat(searchQ)}>交給 HERMES 找</button>
                </div>
              )}
              {parsed.mode === 'search' && (status === 'ok' || busy) && resp && KIND_ORDER.map((k) => {
                const g = groups.find((x) => x.kind === k)
                if (!g) return null
                return (
                  <div key={k} role="group" aria-label={kindLabel(k)}>
                    <div className="om-grp" aria-hidden="true"><span className="om-lb">{kindLabel(k)}</span><span className="om-lb">{g.count}</span></div>
                    {g.items.map((h) => {
                      idx += 1
                      const i = idx
                      const on = !detour && i === sel
                      if (h.kind === 'insight') {
                        return <InsightHit key={`${h.kind}:${h.id}`} hit={h} i={i} on={on} q={searchQ} onPick={pick} dots={h.meta && 'thread' in h.meta ? threadDots(h.id, h.meta.thread, insightHits) : []} />
                      }
                      return (
                        <HitCard key={`${h.kind}:${h.id}`} hit={h} i={i} on={on} q={searchQ} model={models.get(`${h.kind}:${h.id}`) ?? null} onPick={pick} onSearch={startWith} pw={pw} onNotice={setNotice} />
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
          {(parsed.mode === 'search' || repoMode) && (
            <div className="om-panel om-reader" onMouseMove={glow}>
              <OmniSearchReader pw={pw}
                item={repoMode ? (repoState === 'ok' ? curItem : null) : status === 'ok' ? curItem : null}
                topics={ctx?.topics ?? null}
                preview={prev} q={repoMode ? '' : searchQ} expanded={expanded}
                onToggleExpand={() => setExpanded((v) => !v)}
                onOpen={() => { if (cur) { if (repoMode) openRepo(cur); else openItem(cur) } }} onJump={jump}
              />
            </div>
          )}
        </div>
      )

  const popBody = <>{lockNote}{browse}{shortcutRow}{guess}{toast}{results}</>

  return (
    <section ref={rootRef} className={`om-root${compact ? ' om-compact' : ''}`} data-searching={searching ? 'true' : 'false'} aria-label="全站搜尋">
      {!compact && pulse > 0 && <span key={pulse} className="om-pulse" aria-hidden="true" />}
      {!compact && !searching && <h2 className="om-title">一個框<em>・</em>搜全部</h2>}
      {ask}
      {compact ? (
        <div className="om-pop" data-testid="om-pop" hidden={!popOpen}>{popBody}</div>
      ) : (
        popBody
      )}
    </section>
  )
}
