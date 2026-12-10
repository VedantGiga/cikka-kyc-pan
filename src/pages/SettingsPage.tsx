import { LogOut, ShieldCheck, User } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader } from '../components/ui/primitives'
import { ROLE_LABEL, useAuth } from '../auth/AuthContext'
import { fmtDateTime } from '../lib/time'
import { API_BASE, USE_MOCKS } from '../api/client'
import { appEnv } from './login/Ticket'

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between py-3 border-t border-line first:border-0 text-[13px]"><span className="text-ink-soft">{k}</span><span className="text-right">{v}</span></div>
}

export function SettingsPage() {
  const { user, logout, sessionStartedAt } = useAuth()
  if (!user) return null
  return (
    <>
      <PageHeader title="Settings" subtitle="Your profile and session." />
      <div className="grid grid-cols-2 gap-4 max-w-5xl">
        <Card><CardHeader icon={User} title="Profile" />
          <div className="px-5 pb-4"><Row k="Name" v={user.name} /><Row k="Email" v={user.email} /><Row k="Role" v={<span className="chip bg-brand-tint text-brand-700">{ROLE_LABEL[user.role]}</span>} /><Row k="Two-factor (TOTP)" v={user.totpEnabled === false ? 'Not enabled' : 'Enabled'} /><Row k="Last login" v={fmtDateTime(user.lastLoginAt)} /></div>
        </Card>
        <Card><CardHeader icon={ShieldCheck} title="Session" />
          <div className="px-5 pb-4">
            <Row k="Signed in (this tab)" v={sessionStartedAt ? fmtDateTime(new Date(sessionStartedAt).toISOString()) : '—'} />
            <Row k="Idle timeout" v="15 minutes" />
            <Row k="Environment" v={appEnv()} />
            <Row k="API" v={<span className="font-mono text-[12px]">{API_BASE}{USE_MOCKS ? ' (mock)' : ''}</span>} />
            <Row k="Credentials" v="httpOnly cookies (not readable by scripts)" />
            <div className="pt-4 border-t border-line">
              <button className="btn-danger" onClick={() => logout()}><LogOut className="h-4 w-4" />Sign out of all sessions</button>
              <p className="text-[12px] text-ink-muted mt-2">Revokes your refresh token on the server and clears this browser’s session.</p>
            </div>
          </div>
        </Card>
      </div>
    </>
  )
}
