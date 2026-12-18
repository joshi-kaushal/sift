import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Pairing } from './Pairing'
import { initializeTheme } from './Settings'
import { initializeInstall } from './Install'
import './style.css'
initializeTheme()
initializeInstall()
createRoot(document.getElementById('root')!).render(
  document.documentElement.dataset.pairing === 'true' ? <Pairing /> : <App />,
)
