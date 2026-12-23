import { type ReactNode, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { type Live, useLive } from './live.ts'
import { Achievements } from './pages/Achievements.tsx'
import { Backlog } from './pages/Backlog.tsx'
import { Codes } from './pages/Codes.tsx'
import { Board } from './pages/Board.tsx'
import { Characters } from './pages/characters/Characters.tsx'
import { Plan } from './pages/Plan.tsx'
import { Compare } from './pages/Compare.tsx'
import { FirstRun } from './pages/FirstRun.tsx'
import { FriendProfile } from './pages/FriendProfile.tsx'
import { Friends } from './pages/Friends.tsx'
import { Gallery } from './pages/Gallery.tsx'
import { Overlay } from './pages/Overlay.tsx'
import { MapPage } from './pages/Map.tsx'
import { Pulls } from './pages/Pulls.tsx'
import { Ledger } from './pages/Ledger.tsx'
import { Results } from './pages/Results.tsx'
import { Settings } from './pages/Settings.tsx'
import { Stats } from './pages/Stats.tsx'
import { YourProfile } from './pages/YourProfile.tsx'
import { SITE_THEME, siteTheme, subscribeSiteTheme, type ThemeSetting, useTheme } from './theme.ts'
import { hashOf, movedTo, type Page, pageOf, routeOf } from './route.ts'
import { endgameShown, placeWhileHidden } from './pages/characters/hidden.ts'
import { closeNote } from './ui/note.tsx'
import { PageBoundary } from './ui/PageBoundary.tsx'
import { SkyBoundary } from './sky/SkyBoundary.tsx'
import { SkyLayer } from './sky/SkyLayer.tsx'
import { TourHost } from './tour/Tour.tsx'

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const onChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

export default function App() {
  const hash = useHash()
  const page = pageOf(hash)
  const live = useLive()
  // A page that opens shows no note (undo design, section 6): the one a page left goes with it.
  useEffect(() => closeNote(), [page])
  // The Gallery is there only while the player has it turned on: its address otherwise opens Settings, where it is.
  const galleryOff = page === 'gallery' && live.settings !== null && !live.settings.gallery_enabled
  useEffect(() => {
    if (galleryOff) window.location.replace(hashOf('settings'))
  }, [galleryOff])
  // The Endgame tab is hidden while the core says so: its address opens the roster. Your week's address, from before the
  // Plan page, opens the Plan page.
  const hiddenPlace = live.status !== null && !endgameShown(live.status) ? placeWhileHidden(hash) : null
  const moved = movedTo(hash)
  useEffect(() => {
    if (hiddenPlace !== null) window.location.replace(hiddenPlace)
    else if (moved !== null) window.location.replace(moved)
  }, [hiddenPlace, moved])
  // The overlay's page (plan 2A-4), which the overlay's window shows over the game: closed at #/overlay, open at
  // #/overlay/open. Its document is see-through: main.tsx makes it so before React draws, and this keeps it in step
  // when the address changes later.
  const overlay = hash.startsWith('#/overlay')
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('ov-doc', overlay)
  }, [overlay])
  // The window's theme: the setting the core keeps (a recording made before themes lacks it: Parchment). The site's browser demo has no
  // core, so the visitor's own choice stands in, and the page draws again when they change it.
  const visitorTheme = useSyncExternalStore(subscribeSiteTheme, siteTheme)
  const kept: ThemeSetting | undefined = live.settings === null ? undefined : (live.settings.theme ?? 'parchment')
  const theme = useTheme(import.meta.env.VITE_SITE_DEMO === '1' ? (visitorTheme ?? SITE_THEME) : kept)
  if (overlay) {
    // Over the game nothing shows until the core has answered, and nothing before the risk statement is acknowledged.
    if (live.status === null || live.settings === null || !live.settings.risk_acknowledged) return null
    return <Overlay live={live} open={hash === '#/overlay/open'} />
  }
  if (live.status === null || live.settings === null) {
    // Nothing to show yet: either the first answer is on its way, or the core is not there.
    return (
      <div className="gb-wait" role="status">
        {live.problem ?? 'Opening Guild Board…'}
      </div>
    )
  }
  if (!live.settings.risk_acknowledged) {
    return <FirstRun live={live} status={live.status} settings={live.settings} />
  }
  // A page that fails as it is drawn leaves the rail and says so, and is drawn again at another address or the next event.
  // The sky and the winter decorations are the window's, once, behind and in front of every page (never the overlay's); a sky
  // that fails draws nothing and leaves the page as it is.
  return (
    <>
      <SkyBoundary>
        <SkyLayer live={live} theme={theme} />
      </SkyBoundary>
      <PageBoundary page={galleryOff ? 'settings' : page} live={live} again={[hash, live.version]}>
        {pageShown(page, hash, live, galleryOff, hiddenPlace)}
      </PageBoundary>
      <TourHost live={live} page={page} />
    </>
  )
}

/** The page the address names, in the frame of the rail. */
function pageShown(page: Page, hash: string, live: Live, galleryOff: boolean, hiddenPlace: string | null): ReactNode {
  if (page === 'achievements') return <Achievements live={live} />
  if (page === 'stats') {
    const stats = routeOf(hash)
    return stats.page === 'stats' ? <Stats live={live} route={stats} /> : null
  }
  if (page === 'settings' || galleryOff) return <Settings live={live} />
  if (page === 'gallery') return <Gallery live={live} />
  if (page === 'backlog') return <Backlog live={live} />
  if (page === 'pulls') return <Pulls live={live} />
  if (page === 'ledger') return <Ledger live={live} />
  if (page === 'results') return <Results live={live} />
  const route = hiddenPlace !== null ? routeOf('#/characters') : routeOf(hash)
  if (route.page === 'friends') {
    if (route.view === 'me') return <YourProfile live={live} />
    if (route.view === 'friend') return <FriendProfile key={route.user} live={live} user={route.user} />
    if (route.view === 'compare') return <Compare key={route.user} live={live} user={route.user} />
    return <Friends live={live} />
  }
  if (route.page === 'characters') return <Characters live={live} route={route} />
  if (page === 'plan') return <Plan live={live} />
  if (page === 'codes') return <Codes live={live} />
  if (page === 'map') return <MapPage live={live} />
  return <Board live={live} />
}
