import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AccountsApp, createAccountsRuntime } from './accounts-app'
import './styles/base.css'

const root = document.getElementById('root')
if (!root) throw new Error('FitQuest root element is missing')

createRoot(root).render(
  <StrictMode>
    <AccountsApp runtime={createAccountsRuntime()} />
  </StrictMode>,
)
