// 頁首的版本按鈕（點開版本歷程對話框）。
import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { VersionHistoryDialog } from './VersionHistoryDialog'
import { CV, FONT } from './theme'
import { VERSION_HISTORY } from './versionHistoryModel'

// 2.53.0：頂欄壓成單列，按鈕高度與帳號、⚙ 對齊（不再 marginTop）。
// Trigger lives in the header's right-hand block (see InstrumentPanelView) —
// the header had empty room and this used to be a cramped bottom-left
// popover (300px wide, 60vh scroll, small type) that was awkward to read.
// The panel itself is now a proper centered modal, sized for actually
// reading changelogs rather than squinting at a corner popover.
// 2026-10-09：內容改成 pf-cwh 那種時間軸（左版號日期、右標題可折疊，見 VersionHistoryDialog.tsx）。
export function VersionHistory() {
  const [expanded, setExpanded] = useState(false)
  const closeHistory = useCallback(() => setExpanded(false), [])
  const latest = VERSION_HISTORY[0]!
  return (
    <>
      <button type="button" className="tb-ver" onClick={() => setExpanded(true)} title="版本歷程" aria-label={`版本歷程 v${latest.version}`} style={{
        display: 'inline-flex', alignItems: 'center', gap: '6px', background: CV.panel, border: `1px solid ${CV.line}`, borderRadius: '5px',
        padding: '0.3rem 0.6rem', cursor: 'pointer', fontFamily: FONT.mono, fontSize: '0.64rem', color: CV.steel, whiteSpace: 'nowrap', lineHeight: 1.2,
      }}>
        <span style={{ color: CV.amber, fontWeight: 600 }}>v{latest.version}</span>
        <span style={{ color: CV.steelDim }}>版本歷程 ▸</span>
      </button>
      {/* 5.0.1：掛到 body。頂欄 .chrome-top 有 backdrop-filter，會把 position:fixed 的對話框困在 80px 高的頂欄裡、上緣被切掉 */}
      {expanded && createPortal(<VersionHistoryDialog entries={VERSION_HISTORY} onClose={closeHistory} />, document.body)}
    </>
  )
}
