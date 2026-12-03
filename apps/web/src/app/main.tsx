import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/base.css'

const root = document.getElementById('root')
if (!root) throw new Error('FitQuest root element is missing')

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>FitQuest</h1>
      <p>Приложение находится в разработке.</p>
    </main>
  </StrictMode>,
)
