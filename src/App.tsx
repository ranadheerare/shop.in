import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import AdminPortal from './pages/admin/AdminPortal'
import Home from './pages/Home'
import OwnerApp from './pages/OwnerApp'
import OwnerLogin from './pages/OwnerLogin'
import Storefront from './pages/Storefront'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<OwnerLogin />} />
        <Route path="/app/*" element={<OwnerApp />} />
        <Route path="/shop/:slug" element={<Storefront />} />
        <Route path="/admin" element={<AdminPortal />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
