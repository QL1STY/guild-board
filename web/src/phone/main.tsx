import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/alegreya-sans/400.css'
import '@fontsource/alegreya-sans/500.css'
import '@fontsource/alegreya-sans/700.css'
import '@fontsource/alegreya-sans/800.css'
import '../styles/tokens.css'
import '../styles/themes.css'
import './phone.css'
import { resolveTheme } from '../theme.ts'
import { wearSprings } from './motion.ts'
import Phone from './Phone.tsx'
import { chosenTheme } from './themes.ts'

// The theme before the first paint.
document.documentElement.dataset.theme = resolveTheme(chosenTheme() ?? 'system', window.matchMedia('(prefers-color-scheme: dark)').matches)
wearSprings(document.documentElement)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Phone />
  </StrictMode>,
)
