import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from '@sentry/react'
import './index.css'
import AppRoutes from './AppRoutes.tsx'
import { initializeErrorTracking } from './services/errorTracking'

initializeErrorTracking()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<main className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-bold">ShopVerse couldn’t load this page</h1>
      <p className="mt-2">Reload the page to try again.</p>
      <button type="button" className="mt-4 underline" onClick={() => window.location.reload()}>Reload page</button>
    </main>}>
      <AppRoutes />
    </ErrorBoundary>
  </StrictMode>,
)
