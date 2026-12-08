import { lazy, Suspense, useEffect } from 'react'
import { Footer } from './components/ui'
import { useRoute, type View } from './lib/router'
import { Home } from './pages/Home'

// The dashboard brings the fetchers, chess.js and the charts, so the home page loads without them.
const VIEW_TITLE: Record<View, string> = {
  overview: 'Overview',
  road: 'Road to your next rating',
  skills: 'Skills',
  behaviour: 'Behaviour',
  puzzles: 'Puzzles',
  openings: 'Openings',
  analysis: 'Analysis',
}

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Compare = lazy(() => import('./pages/Compare'))
const Privacy = lazy(() => import('./pages/Privacy').then((m) => ({ default: m.Privacy })))

export default function App() {
  const route = useRoute()
  useEffect(() => {
    document.title =
      route.page === 'dashboard'
        ? `${route.username} · ${VIEW_TITLE[route.view]} — BoostElo chess`
        : route.page === 'compare'
          ? `${route.a.username} vs ${route.b.username} · Compare — BoostElo chess`
          : route.page === 'privacy'
          ? 'Privacy — BoostElo'
          : 'BoostElo — Discover what separates your chess from the next rating level'
  }, [route])
  return (
    <>
      {route.page === 'dashboard' ? (
        <Suspense fallback={<div className="min-h-screen" />}>
          {/* Keyed so switching player starts from a clean slate. */}
          <Dashboard key={`${route.platform}/${route.username}`} {...route} />
        </Suspense>
      ) : route.page === 'compare' ? (
        <Suspense fallback={<div className="min-h-screen" />}>
          <Compare key={`${route.a.platform}/${route.a.username}/${route.b.platform}/${route.b.username}`} {...route} />
        </Suspense>
      ) : route.page === 'privacy' ? (
        <Suspense fallback={<div className="min-h-screen" />}>
          <Privacy />
        </Suspense>
      ) : (
        <Home />
      )}
      <Footer />
    </>
  )
}
