import { useRoute } from './lib/router'
import { Dashboard } from './pages/Dashboard'
import { Home } from './pages/Home'

export default function App() {
  const route = useRoute()
  if (route.page === 'dashboard') {
    // Keyed so switching player starts from a clean slate.
    return <Dashboard key={`${route.platform}/${route.username}`} {...route} />
  }
  return <Home />
}
