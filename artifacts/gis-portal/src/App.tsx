// 翰翰儀表板入口（7.6.0）：整站就是一片海。舊網址全部落到海上對應的位置；沒登入或海圖拿不到時，只說清楚怎麼了、下一步做什麼。
import { useEffect, useState } from 'react'
import { loginHref } from './authView'
import { MeridianShell } from './MeridianShell'
import { goto, installLinkInterceptor } from './navBack'
import { apiFetchDashboard, clearUnlock, readUnlock, type DashboardSummary } from './portalApi'
import { isSeaHash } from './sea/seaRoute'
import { SeaWorld } from './sea/SeaWorld'
import { clearTimelineCache } from './timelineCache'
import './portal.css'
import './meridian.css'

/** 認不得的網址回到今天，不留在一個空的地方 */
const settle = (): void => {
  const h = window.location.hash
  if (h && (h === '#' || !isSeaHash(h))) { try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search) } catch { /* 換不了也照樣顯示今天 */ } }
}

export default function App() {
  settle()
  const [dashboard, setDashboard] = useState<DashboardSummary[]>([])
  const [pw, setPw] = useState<string | null>(() => readUnlock())
  const [down, setDown] = useState(false)

  useEffect(() => {
    window.addEventListener('hashchange', settle)
    return () => window.removeEventListener('hashchange', settle)
  }, [])
  useEffect(() => installLinkInterceptor(), [])
  useEffect(() => {
    if (!pw) { clearTimelineCache(); return }
    apiFetchDashboard(pw).then(({ summaries, unlocked }) => {
      setDashboard(summaries)
      if (!unlocked) { clearTimelineCache(); clearUnlock(); setPw(null) }
    }).catch(() => { /* 少了六維照樣出海 */ })
  }, [pw])

  return (
    <MeridianShell unlockedPassword={pw}>
      {!pw ? (
        <div className="sea-gate" data-testid="sea-gate">
          <h1>翰翰儀表板</h1><p>這是個人的入口，登入後才看得到海。</p>
          <a href={loginHref(import.meta.env.BASE_URL ?? '/')}>用 Google 登入</a>
        </div>
      ) : down ? (
        <div className="sea-gate" role="alert" data-testid="sea-down">
          <h1>海圖暫時打不開</h1><p>可能是網路斷了，或資料還沒送到。</p>
          <button type="button" onClick={() => setDown(false)}>再試一次</button><button type="button" onClick={() => { setDown(false); goto('') }}>回到今天</button>
        </div>
      ) : <SeaWorld pw={pw} on dashboard={dashboard} onFail={() => setDown(true)} />}
    </MeridianShell>
  )
}
