// 場景起不來的裝置：照舊用文字版面，內容不會少。
import { ArchitectureView } from './ArchitectureView'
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
import { YearReview } from './YearReview'

const none = () => {}
export function RoomFlat({ room, want, pw }: { room: RoomKey; want: string | null; pw: string }) {
  const tab = (route: Parameters<typeof TensePage>[0]['route']) => <TensePage route={route} unlocked unlockedPassword={pw} onRequestUnlock={none} />
  switch (room) {
    case 'ideas': return <IdeasPage route={parseIdeasHash(window.location.hash) ?? { kind: 'latest' }} unlockedPassword={pw} onRequestUnlock={none} />
    case 'maybe': return <IdeasPage route={{ kind: 'maybe', card: want }} unlockedPassword={pw} onRequestUnlock={none} />
    case 'views': return tab({ tense: 'future', tab: 'views' })
    case 'rules': return tab({ tense: 'future', tab: 'principles' })
    case 'thought': return <ThoughtPage unlockedPassword={pw} onRequestUnlock={none} />
    case 'hearts': return tab({ tense: 'past', tab: 'islands' })
    case 'reports': return tab({ tense: 'past', tab: 'reports' })
    case 'desk': return <DossierView unlockedPassword={pw} route="index" onRequestUnlock={none} />
    case 'repos': return <RepoTreePage unlockedPassword={pw} onRequestUnlock={none} />
    case 'year': return <YearReview year={Number(want ?? taipeiDate(new Date()).slice(0, 4))} unlocked unlockedPassword={pw} toneOf={hhiTone} onRequestUnlock={none} />
    case 'route': return <ArchitectureView unlockedPassword={pw} onBack={none} onRequestUnlock={none} />
    case 'around': return <FoodMapView onBack={none} unlockedPassword={pw} autoNearby />
    case 'handbook': case 'topic': return <KnowledgeView unlockedPassword={pw} onRequestUnlock={none} />
  }
}
