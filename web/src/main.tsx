import '@fontsource-variable/google-sans-flex/wght.css'
import '@fontsource-variable/google-sans-code/wght.css'
import './design/tokens.css'
import './design/base.css'
// Ahead of components.css so our sheet rules win.
import './design/vaul.css'
import './design/components.css'
import './design/patterns.css'
import './design/forms.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { queryClient } from './api/queries'
import { router } from './app/router'
import { TooltipProvider } from './design/overlays'

async function start() {
  if (import.meta.env.DEV) {
    const { startMocks } = await import('./mocks/browser')
    await startMocks()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}

void start()
