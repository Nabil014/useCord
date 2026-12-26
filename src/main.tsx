import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import '@fontsource-variable/onest/index.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(<App />)
