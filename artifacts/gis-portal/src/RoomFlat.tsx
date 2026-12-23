// 場景起不來的裝置：照舊用文字版面，內容不會少。
import { DossierView } from './DossierView'
import { IdeasPage } from './IdeasPage'
import { KnowledgeView } from './KnowledgeView'
import { RepoTreePage } from './RepoTreePage'
import { TensePage } from './TensePage'
import type { RoomKey } from './rooms'

const none = () => {}
export function RoomFlat({ room, want, pw }: { room: RoomKey; want: string | null; pw: string }) {
  const tab = (route: Parameters<typeof TensePage>[0]['route']) => <TensePage route={route} unlocked unlockedPassword={pw} onRequestUnlock={none} />
  switch (room) {
    case 'ideas': return <IdeasPage route={{ kind: 'latest' }} unlockedPassword={pw} onRequestUnlock={none} />
    case 'maybe': return <IdeasPage route={{ kind: 'maybe', card: want }} unlockedPassword={pw} onRequestUnlock={none} />
    case 'views': return tab({ tense: 'future', tab: 'views' })
    case 'rules': return tab({ tense: 'future', tab: 'principles' })
    case 'thought': return tab({ tense: 'future', tab: 'thought' })
    case 'hearts': return tab({ tense: 'past', tab: 'islands' })
    case 'reports': return tab({ tense: 'past', tab: 'reports' })
    case 'desk': return <DossierView unlockedPassword={pw} route="index" onRequestUnlock={none} />
    case 'repos': return <RepoTreePage unlockedPassword={pw} onRequestUnlock={none} />
    case 'handbook': case 'topic': return <KnowledgeView unlockedPassword={pw} onRequestUnlock={none} />
  }
}
