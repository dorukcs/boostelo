import { lazy, Suspense } from 'react'
import { useRoute } from './lib/router'
import { Home } from './pages/Home'

// The dashboard brings the fetchers, chess.js and the charts, so the home page loads without them.
const Dashboard = lazy(() => import('./pages/Dashboard'))

export default function App() {
  const route = useRoute()
  if (route.page === 'dashboard') {
    return (
      <Suspense fallback={<div className="min-h-screen" />}>
        {/* Keyed so switching player starts from a clean slate. */}
        <Dashboard key={`${route.platform}/${route.username}`} {...route} />
      </Suspense>
    )
  }
  return <Home />
}
