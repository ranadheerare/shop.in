import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastHost } from './components/ToastHost'
import { Spinner } from './components/ui'
import Home from './pages/Home'

// Customers only ever need Home and the storefront: keep the console and the
// admin portal out of the first download.
const Storefront = lazy(() => import('./pages/Storefront'))
const OwnerLogin = lazy(() => import('./pages/OwnerLogin'))
const OwnerApp = lazy(() => import('./pages/OwnerApp'))
const AdminPortal = lazy(() => import('./pages/admin/AdminPortal'))

export default function App() {
  return (
    <HashRouter>
      <ToastHost>
        <Suspense fallback={<Spinner label="Loading…" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<OwnerLogin />} />
            <Route path="/app/*" element={<OwnerApp />} />
            <Route path="/shop/:slug" element={<Storefront />} />
            <Route path="/admin" element={<AdminPortal />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ToastHost>
    </HashRouter>
  )
}
