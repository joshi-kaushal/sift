import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Pairing } from './Pairing'
import './style.css'
createRoot(document.getElementById('root')!).render(
  document.documentElement.dataset.pairing === 'true' ? <Pairing /> : <App />,
)
