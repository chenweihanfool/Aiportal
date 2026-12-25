// 場景起不來的裝置：照舊用文字版面，內容不會少。
import { ArchitectureView } from './ArchitectureView'
import { CrewFlat } from './CrewFlat'
import { DossierView } from './DossierView'
import { FoodMapView } from './FoodMapView'
import { hhiTone } from './format'
import { taipeiDate } from './homeView'
import { parseIdeasHash } from './ideaMap'
import { IdeasPage } from './IdeasPage'
import { KnowledgeView } from './KnowledgeView'
import { RepoTreePage } from './RepoTreePage'
import { TensePage } from './TensePage'
import { ThoughtPage } from './ThoughtPage'
import type { RoomKey } from './rooms'
import { useEffect, useRef } from 'react'
import { TripsView } from './TripsView'
import { goBack, gotoLateral } from './navBack'
import { YearReview } from './YearReview'

const none = () => {}
export function RoomFlat({ room, want, pw }: { room: RoomKey; want: string | null; pw: string }) {
  const tab = (route: Parameters<typeof TensePage>[0]['route']) => <div className="hsk-in"><TensePage route={route} unlocked unlockedPassword={pw} onRequestUnlock={none} /></div>
  switch (room) {
    case 'ideas': return <IdeasPage route={parseIdeasHash(window.location.hash) ?? { kind: 'latest' }} unlockedPassword={pw} onRequestUnlock={none} />
    case 'maybe': return <IdeasPage route={{ kind: 'maybe', card: want }} unlockedPassword={pw} onRequestUnlock={none} />
    case 'views': return tab({ tense: 'future', tab: 'views' })
    case 'rules': return tab({ tense: 'future', tab: 'principles' })
    case 'thought': return <ThoughtPage unlockedPassword={pw} onRequestUnlock={none} />
    case 'hearts': return tab({ tense: 'past', tab: 'islands' })
    case 'reports': return tab({ tense: 'past', tab: 'reports' })
    case 'crew': return <CrewFlat who={want} pw={pw} />
    case 'desk': return <DossierView unlockedPassword={pw} route="index" onRequestUnlock={none} />
    case 'repos': return <RepoTreePage unlockedPassword={pw} onRequestUnlock={none} />
    case 'year': return <YearReview year={Number(want ?? taipeiDate(new Date()).slice(0, 4))} unlocked unlockedPassword={pw} toneOf={hhiTone} onRequestUnlock={none} />
    case 'route': return <ArchitectureView unlockedPassword={pw} onBack={() => goBack('')} onRequestUnlock={none} />
    case 'around': return <FoodMapView onBack={() => goBack('')} unlockedPassword={pw} autoNearby />
    case 'handbook': case 'topic': return <KnowledgeView unlockedPassword={pw} onRequestUnlock={none} />
    case 'day': case 'tlWeek': case 'tlMonth': case 'tlQuarter': case 'tlYear': return null
  }
}

/** 玩樂的文字版：海上的台灣畫不出來時，遊記和美食地圖照舊是完整的清單；hash＝從哪個網址來的 */
export function TravelFlat({ hash, pw }: { hash: string; pw: string }) {
  const map = /[?&]map=([^&]*)/.exec(hash), food = map !== null || /^#(present\/)?food$/.test(hash), named = food || /^#(present\/)?trips$/.test(hash)
  let name = ''
  try { name = decodeURIComponent(map?.[1] ?? '') } catch { /* 網址壞掉就不指名 */ }
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (!named) return; const id = setTimeout(() => box.current?.scrollIntoView({ block: 'start' }), 60); return () => clearTimeout(id) }, [hash, named])
  return (
    <section ref={box} data-testid="travel-flat" className="m-tense-embed" aria-label={food ? '美食地圖' : '遊記'}>
      <p className="hsk-moves">{[['遊記', '#trips', !food], ['美食地圖', '#food', food]].map(([l, h, on]) => <button key={String(l)} type="button" aria-pressed={on as boolean} onClick={() => gotoLateral(String(h))}>{l}</button>)}</p>
      {food ? <FoodMapView key={name} find={name || null} onBack={() => goBack('')} unlockedPassword={pw} /> : <TripsView tripId={null} unlockedPassword={pw} />}
    </section>
  )
}
