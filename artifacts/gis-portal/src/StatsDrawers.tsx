import { useAsync } from './homeHooks'
import { fetchPushStats14, fetchPushStats30, fetchSearchStats14 } from './statsApi'
import { COLD_MAX_RATE, COLD_MIN_SHOWN, coldKinds } from './nowCards'
import { KIND_LABEL, pctText } from './statusAsideModel'

// STATUS 右欄兩個小抽屜的內容（2.88.0）：搜尋統計、推送統計，都是近 14 天，打開時才讀。

/** 3.4.0：最弱面向卡、3.6.0：幸福配方卡的標籤（KIND_LABEL 在 statusAside.ts，這裡只補推送統計用得到的） */
const EXTRA_KIND_LABEL: Record<string, string> = { boost: '最弱面向', recipe: '幸福配方' }

function Kv({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <div className="st-kv" title={hint}>
      <span className="st-kv-k">{k}</span>
      <b className="st-kv-v">{v}</b>
    </div>
  )
}

export function SearchStatsPanel({ pw }: { pw: string }) {
  const s = useAsync(pw, fetchSearchStats14)
  const d = s.data?.value ?? null
  if (s.error && !s.data) return <p className="hm-note hm-note--bad" role="status">搜尋統計暫時無法取得。</p>
  if (s.loading) return <p className="hm-note">載入中…</p>
  if (!d) return <p className="hm-note">後端還沒提供搜尋統計。</p>
  return (
    <div data-testid="search-stats-panel">
      <p className="hm-note">近 {d.days || 14} 天。查無結果率高，代表你常找、系統卻找不到——查無結果最多的詞就是知識庫該補的地方。</p>
      <div className="st-kvs">
        <Kv k="搜尋次數" v={String(d.searches)} />
        <Kv k="查無結果" v={`${d.zero} 次・${d.searches > 0 ? pctText(d.zeroRate) : '—'}`} hint="沒有任何結果的搜尋佔全部的比例" />
        <Kv k="有點開結果" v={`${d.clicked} 次・${d.searches > 0 ? pctText(d.clickRate) : '—'}`} hint="搜尋後有點開任何一筆的比例" />
      </div>
      <h3 className="hm-h3">查無結果最多的詞</h3>
      {d.topZero.length === 0 ? <p className="hm-muted">這段時間沒有查無結果的詞。</p> : (
        <ol className="st-toplist">
          {d.topZero.map((t) => <li key={t.q}><span>{t.q}</span><b>{t.count} 次</b></li>)}
        </ol>
      )}
    </div>
  )
}

export function PushStatsPanel({ pw }: { pw: string }) {
  const s = useAsync(pw, fetchPushStats14)
  const s30 = useAsync(pw, fetchPushStats30)
  const d = s.data?.value ?? null
  const cold = coldKinds(s30.data?.value?.byKind)
  if (s.error && !s.data) return <p className="hm-note hm-note--bad" role="status">推送統計暫時無法取得。</p>
  if (s.loading) return <p className="hm-note">載入中…</p>
  if (!d) return <p className="hm-note">後端還沒提供推送統計。</p>
  return (
    <div data-testid="push-stats-panel">
      <p className="hm-note">近 {d.days || 14} 天，「現在用得上」卡片的成效。點開率低、沒用率高的種類，就是該調整推送條件的地方。</p>
      <div className="st-kvs">
        <Kv k="顯示過的卡" v={String(d.shown)} />
        <Kv k="被點開" v={`${d.opened} 則・${d.shown > 0 ? pctText(d.openRate) : '—'}`} />
        <Kv k="有用" v={`${d.useful} 則`} />
        <Kv k="沒用" v={`${d.useless} 則・${d.shown > 0 ? pctText(d.uselessRate) : '—'}`} />
        <Kv k="有推送的天數" v={`${d.daysWithCards} 天`} />
      </div>
      <h3 className="hm-h3">各種類</h3>
      {d.byKind.length === 0 ? <p className="hm-muted">這段時間還沒有推送紀錄。</p> : (
        <table className="st-table">
          <thead><tr><th scope="col">種類</th><th scope="col">顯示</th><th scope="col">點開</th><th scope="col">有用</th><th scope="col">沒用</th></tr></thead>
          <tbody>
            {d.byKind.map((k) => (
              <tr key={k.kind}>
                <th scope="row">
                  {KIND_LABEL[k.kind] ?? EXTRA_KIND_LABEL[k.kind] ?? k.kind}
                  {cold.has(k.kind) && <span className="st-cold" data-testid="push-cold-tag"> 少推中</span>}
                </th>
                <td>{k.shown}</td><td>{k.opened}</td><td>{k.useful}</td><td>{k.useless}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hm-note">
        {cold.size > 0
          ? `少推中：${[...cold].map((k) => KIND_LABEL[k] ?? EXTRA_KIND_LABEL[k] ?? k).join('、')}。`
          : '目前沒有少推的種類。'}
        近 30 天顯示 {COLD_MIN_SHOWN} 次以上、點開加有用不到 {Math.round(COLD_MAX_RATE * 100)}% 的種類，會排到其他卡後面、一天最多 1 張；顯示變少後 30 天內次數掉下來就會回到原位。釘選提醒與會前看不受影響。
      </p>
    </div>
  )
}
