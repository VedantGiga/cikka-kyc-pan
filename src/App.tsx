import { Navigate, Outlet, Route, Routes, Link } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { AppLayout } from './components/layout/AppLayout'
import { LoginPage } from './pages/login/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { BatchesPage } from './pages/BatchesPage'
import { BatchDetailPage } from './pages/BatchDetailPage'
import { SubmissionsPage } from './pages/SubmissionsPage'
import { ActionRequiredPage } from './pages/ActionRequiredPage'
import { TracesPage } from './pages/TracesPage'
import { ExportsPage } from './pages/ExportsPage'
import { AuditPage } from './pages/AuditPage'
import { TeamPage } from './pages/TeamPage'
import { SettingsPage } from './pages/SettingsPage'
import { Logo } from './components/layout/Logo'
import { Skeleton } from './components/ui/primitives'
import type { Role } from './api/types'

function Boot() {
  return (
    <div className="min-h-screen grid place-items-center bg-app">
      <div className="flex flex-col items-center gap-4 animate-fade-in"><Logo /><Skeleton className="h-1.5 w-40 rounded-full" /></div>
    </div>
  )
}
function RequireAuth() {
  const { status } = useAuth()
  if (status === 'loading') return <Boot />
  if (status === 'anon') return <Navigate to="/login" replace />
  return <Outlet />
}
function RequireRole({ min }: { min: Role }) {
  const { can } = useAuth()
  return can(min) ? <Outlet /> : <Navigate to="/" replace />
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
          <Route path="batches" element={<BatchesPage />} />
          <Route path="batches/:id" element={<BatchDetailPage />} />
          <Route path="submissions" element={<SubmissionsPage />} />
          <Route path="action-required" element={<ActionRequiredPage />} />
          <Route path="traces" element={<TracesPage />} />
          <Route path="exports" element={<ExportsPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route element={<RequireRole min="KYC_ADMIN" />}><Route path="team" element={<TeamPage />} /></Route>
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  )
}
