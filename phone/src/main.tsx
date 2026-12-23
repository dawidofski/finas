import { createRoot } from 'react-dom/client'
import { phone } from './bridge'
import { catchUp, dailyBackup } from './run'
import './style.css'

if (new URLSearchParams(location.search).has('quiet')) {
  // Android opened the page without showing it: a notification came in, or it is morning.
  void (async () => { try { catchUp(); await dailyBackup() } finally { phone.done() } })()
} else {
  catchUp()
  void dailyBackup()
  void import('./App').then(({ App }) => createRoot(document.getElementById('app') as HTMLElement).render(<App />))
}
