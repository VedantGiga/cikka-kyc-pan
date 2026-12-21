import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { Ticket } from './Ticket'
import { LogoMark } from '../../components/layout/Logo'
import { useAuth } from '../../auth/AuthContext'
import { errMsg } from '../../api/errors'

export function LoginPage() {
  const { status, login } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (status === 'authed') return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null); setBusy(true)
    try { await login(email.trim(), password); nav('/', { replace: true }) }
    catch (x) { setErr(errMsg(x)) }
    finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-app grid place-items-center p-6">
      <div className="w-full max-w-[1040px] min-h-[640px] bg-white rounded-[28px] border border-line shadow-[0_40px_80px_-40px_rgba(24,24,27,.25)] grid grid-cols-[1fr_1fr] overflow-hidden">
        <div className="relative bg-gradient-to-b from-zinc-50 to-white flex items-start justify-center border-r border-line/60 overflow-hidden">
          <div className="absolute inset-0 opacity-[0.5] [background-image:radial-gradient(#E4E4E7_1px,transparent_1px)] [background-size:18px_18px]" />
          <div className="relative -mt-2"><Ticket /></div>
        </div>
        <form onSubmit={submit} className="flex flex-col justify-center px-14 py-12">
          <div className="max-w-[360px] w-full mx-auto text-center">
            <LogoMark className="h-14 w-14 mx-auto drop-shadow-[0_6px_14px_rgba(124,58,237,.25)]" />
            <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-brand">Sign in to Cikka Outreach</h1>
            <p className="text-ink-soft mt-1 text-[13px]">Internal tool for seller discovery and outreach.</p>
            <div className="mt-6 space-y-3 text-left">
              <input className="input" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <div className="relative">
                <input className="input pr-10" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-label="Toggle password">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </div>
            {err && <p className="mt-3 text-[13px] text-red-600 text-left" role="alert">{err}</p>}
            <button className="btn-primary w-full mt-5 justify-center" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sign in'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
