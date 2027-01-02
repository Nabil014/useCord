import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import '@fontsource-variable/onest/index.css'
// The ways to draw a name on a profile. The browser only downloads the ones it shows.
import '@fontsource/bangers/400.css'
import '@fontsource/bungee/400.css'
import '@fontsource/jacquard-24/400.css'
import '@fontsource/pixelify-sans/600.css'
import '@fontsource/tilt-neon/400.css'
import '../styles/index.css'

createRoot(document.getElementById('root')!).render(<App />)
