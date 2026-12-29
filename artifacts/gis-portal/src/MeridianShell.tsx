// 海上的頂欄（7.6.0）：回到今天、燈塔的燈、跟 HERMES 說、版本、登入。其他都在海裡，不再有抽屜與浮層。
import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { AccountBadge } from './AuthGate'
import { apiFetchBoardPipeline, apiFetchBoardStatus, apiFetchUsage } from './boardApi'
import { useAsync, useNow } from './homeHooks'
import { badFeedNames, systemLight } from './homeView'
import { SEA_OPEN } from './horizonActions'
import { goto } from './navBack'
import { feedLabelOf, pusherSummary } from './pushHealthModel'
import { VERSION_HISTORY } from './versionHistoryModel'

/** 燈號開著頁面也要跟著變；推送每 3～10 分鐘一輪 */
const REFRESH_MS = 3 * 60_000

export function MeridianShell({ unlockedPassword: pw, children }: { unlockedPassword: string | null; children: ReactNode }) {
  const nowMs = useNow().getTime()
  const pipeline = useAsync(pw, apiFetchBoardPipeline, REFRESH_MS), status = useAsync(pw, apiFetchBoardStatus, REFRESH_MS), usage = useAsync(pw, apiFetchUsage, REFRESH_MS)
  const light = useMemo(() => systemLight({
    nowMs,
    pipeline: { data: pipeline.data, error: pipeline.error },
    status: { data: status.data, error: status.error },
    usage: { data: usage.data, error: usage.error },
    pusher: pusherSummary(status.data?.pushers),
    badFeeds: badFeedNames(status.data?.pushers, feedLabelOf(status.data?.pushers)),
    deadBlocks: [],
  }), [nowMs, pipeline.data, pipeline.error, status.data, status.error, usage.data, usage.error])
  const level = pw && (light.level === 'warn' || light.level === 'crit') ? light.level : ''

  const find = useCallback(() => { window.dispatchEvent(new Event(SEA_OPEN, { cancelable: true })) }, [])
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); find() } }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [find])

  return (
    <div className="m-shell" data-testid="meridian-shell" data-sea>
      <div className="chrome-top">
        <header className="m-topbar">
          <div className="m-topbar-in">
            <button type="button" className="m-brand" data-testid="m-brand" aria-label="翰翰儀表板，回到今天" onClick={() => goto('')}><span className="m-brand-name">翰翰儀表板</span></button>
            <div className="m-top-tools">
              {pw && (
                <>
                  <button type="button" className={`m-tool-item${level ? ' is-alert' : ''}`} data-testid="m-btn-sys" title={light.headline} aria-label={`燈塔：${light.headline}`} onClick={() => goto('#sea/tower')}>
                    <span className={`m-lamp${level ? ` ${level}` : ''}`} aria-hidden="true" />
                    <span className="m-tool-lbl">{level === 'crit' ? '系統異常' : level === 'warn' ? '系統提醒' : '燈塔'}</span>
                  </button>
                  <button type="button" className="m-tool-item" data-testid="m-btn-hermes" aria-label="跟 HERMES 說" onClick={() => goto('#sea/tower/~talk')}>
                    <span style={{ color: 'var(--now)' }} aria-hidden="true">◈</span><span className="m-tool-lbl">HERMES</span>
                  </button>
                  <button type="button" className="m-tool-item m-tool-lbl m-tool-wide" data-testid="m-btn-ver" aria-label="版本歷程：每一版改了什麼" onClick={() => goto(`#sea/tower/~ver/v${VERSION_HISTORY[0]!.version}`)}>v{VERSION_HISTORY[0]!.version}</button>
                </>
              )}
              <span className="m-tool-lbl m-tool-wide"><AccountBadge /></span>
            </div>
          </div>
        </header>
      </div>
      {children}
    </div>
  )
}
