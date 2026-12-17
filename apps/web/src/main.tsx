import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Pairing } from './Pairing'
import { initializeTheme } from './Settings'
import './style.css'
initializeTheme()
createRoot(document.getElementById('root')!).render(
  document.documentElement.dataset.pairing === 'true' ? <Pairing /> : <App />,
)
