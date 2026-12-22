// 「過得怎樣」底下的共用區：想吃想去想玩、陪伴與聯絡提醒（原本在 #present 六面向總覽，6.0.0 抽出來）。
import { useMemo } from 'react'
import { WishList } from './HhiV4Panels'
import { CompanionSection } from './HomeSections'
import { StateFrame } from './StateFrame'
import { activityInsight, apiFetchCompanion, apiFetchPersonActions } from './companion'
import { apiFetchFood } from './foodApi'
import { KIND_ICON, statusLabelFor } from './foodMap'
import { fetchHhiHistoryStrict } from './homeApi'
import { useAsync, useNow } from './homeHooks'
import { blockState, EXPECTED_EVERY_MIN, oldestWantPlace, taipeiDate } from './homeView'
import { apiFetchDailyLife } from './milestones'
import { goto } from './navBack'

const fetchHistory365 = (pw: string) => fetchHhiHistoryStrict(pw, 365)

/** show：玩樂那條稜線只放想吃想玩、關係只放陪伴，沒指定面向時兩塊都放 */
export function PresentExtras({ pw, show, onRequestUnlock }: { pw: string; show: 'all' | 'fun' | 'people'; onRequestUnlock: () => void }) {
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)
  const history365 = useAsync(pw, fetchHistory365)
  const food = useAsync(pw, apiFetchFood)
  const companion = useAsync(pw, apiFetchCompanion)
  const personActions = useAsync(pw, apiFetchPersonActions)
  const dailyLife = useAsync(pw, apiFetchDailyLife)
  const places = food.data?.places ?? []
  const wantEat = useMemo(() => oldestWantPlace(places, now, 'eat'), [places, now])
  const wantGo = useMemo(() => oldestWantPlace(places, now, 'go'), [places, now])
  const foodSt = blockState({
    unlocked: !!pw,
    loading: food.loading,
    error: food.error,
    hasData: !!food.data,
    empty: !!food.data && places.length === 0,
    nowMs,
    expectedEveryMin: EXPECTED_EVERY_MIN.food,
  })
  const companionSt = blockState({
    unlocked: !!pw,
    loading: companion.loading,
    error: companion.error,
    hasData: !!companion.data,
    nowMs,
    updatedAtMs: companion.data ? Date.parse(companion.data.computedAt) : null,
    expectedEveryMin: 10,
  })
  const actInsight = useMemo(() => activityInsight(history365.data ?? [], dailyLife.data), [history365.data, dailyLife.data])

  return (
    <>
      {show !== 'people' && (
        <>
      {/* 想吃／想去最久沒去小盒＋想玩清單（對應舊 StatusAside st-fun-eat／st-fun-go 與 WishList） */}
      <section className="m-present-panel" data-testid="present-fun-box" aria-label="想吃想去與想玩清單">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <h2>想吃、想去、想玩</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="hair-btn sm" onClick={() => goto('#present/food')}>開美食地圖 →</button>
          </div>
        </div>
        <StateFrame
          status={foodSt}
          source="想吃／想去地點"
          onRequestUnlock={onRequestUnlock}
          onRetry={food.reload}
          empty={<p className="m-muted" style={{ margin: 0, fontSize: '0.82rem' }}>還沒有想吃或想去的地點紀錄。</p>}
        >
          <div className="present-want-grid">
            <button
              type="button"
              className="present-want-card"
              data-testid="st-fun-eat"
              onClick={() => goto('#present/food')}
            >
              <span className="m-kicker">{KIND_ICON.food} 最久沒去的想吃</span>
              {wantEat ? (
                <>
                  <strong>{wantEat.place.name}</strong>
                  <span className="m-muted">
                    {wantEat.place.area ? `${wantEat.place.area}・` : ''}{statusLabelFor(wantEat.place.kind, 'want')} {wantEat.days} 天了
                  </span>
                </>
              ) : (
                <span className="m-muted">目前沒有待吃的店</span>
              )}
            </button>
            <button
              type="button"
              className="present-want-card"
              data-testid="st-fun-go"
              onClick={() => goto('#present/food')}
            >
              <span className="m-kicker">📍 最久沒去的想去</span>
              {wantGo ? (
                <>
                  <strong>{wantGo.place.name}</strong>
                  <span className="m-muted">
                    {wantGo.place.area ? `${wantGo.place.area}・` : ''}{statusLabelFor(wantGo.place.kind, 'want')} {wantGo.days} 天了
                  </span>
                </>
              ) : (
                <span className="m-muted">目前沒有待去的景點</span>
              )}
            </button>
          </div>
        </StateFrame>
        <WishList pw={pw} />
      </section>
        </>
      )}
      {show !== 'fun' && (
        <>
      {/* 陪伴人物行動（歷年今天、很久沒聯絡＋已聯絡／暫緩 30 天／不再提醒、什麼事讓你變好） */}
      <section className="m-present-panel" data-testid="present-companion-box" aria-label="陪伴與聯絡提醒">
        <CompanionSection
          st={companionSt}
          data={companion.data}
          insight={actInsight}
          onRequestUnlock={onRequestUnlock}
          onRetry={companion.reload}
          pw={pw}
          today={todayIso}
          actions={personActions.data ?? undefined}
          onActionsChange={personActions.reload}
          actionsReady={personActions.data !== null}
        />
      </section>
        </>
      )}
    </>
  )
}
