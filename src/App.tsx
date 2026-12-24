import { RepliesPage } from './pages/RepliesPage'
import { Navigate, Outlet, Route, Routes, Link } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { AppLayout } from './components/layout/AppLayout'
import { LoginPage } from './pages/login/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { BrandsPage } from './pages/BrandsPage'
import { FoundersPage } from './pages/FoundersPage'
import { TemplatesPage } from './pages/TemplatesPage'
import { SentEmailsPage } from './pages/SentEmailsPage'
import { Logo } from './components/layout/Logo'
import { Skeleton } from './components/ui/primitives'

function Boot() {
  return <div className="min-h-screen grid place-items-center bg-app"><div className="flex flex-col items-center gap-4 animate-fade-in"><Logo /><Skeleton className="h-1.5 w-40 rounded-full" /></div></div>
}
function RequireAuth() {
  const { status } = useAuth()
  if (status === 'loading') return <Boot />
  if (status === 'anon') return <Navigate to="/login" replace />
  return <Outlet />
}
function NotFound() {
  return <div className="py-24 text-center"><div className="text-[48px] font-semibold text-brand">404</div><p className="text-ink-soft">This page doesn’t exist.</p><Link to="/" className="btn-ghost mt-4">Back to dashboard</Link></div>
}

export default function App() {
  const { status } = useAuth()
  return (
    <Routes>
      <Route path="/login" element={status === 'loading' ? <Boot /> : <LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="brands" element={<BrandsPage />} />
          <Route path="founders" element={<FoundersPage />} />
          <Route path="sent" element={<SentEmailsPage />} />
          <Route path="replies" element={<RepliesPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  )
}
