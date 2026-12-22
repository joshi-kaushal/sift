import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Pairing } from './Pairing'
import { initializeTheme } from './themes'
import { initializeInstall } from './Install'
import './style.css'
import './settings.css'
initializeTheme()
initializeInstall()
createRoot(document.getElementById('root')!).render(
  document.documentElement.dataset.pairing === 'true' ? <Pairing /> : <App />,
)
