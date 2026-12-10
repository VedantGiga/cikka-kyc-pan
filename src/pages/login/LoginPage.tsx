import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import QRCode from 'qrcode'
import { ArrowLeft, Copy, Eye, EyeOff, Info, Loader2 } from 'lucide-react'
import { Ticket } from './Ticket'
import { LogoMark } from '../../components/layout/Logo'
import { OtpInput } from '../../components/OtpInput'
import { authApi } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { useAuth } from '../../auth/AuthContext'
import { useToast } from '../../components/ui/Toast'
import { USE_MOCKS } from '../../api/client'

const credSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required').max(256),
})

type Step =
  | { kind: 'creds' }
  | { kind: 'totp'; challengeToken: string }
  | { kind: 'setup'; challengeToken: string; secret: string; qr: string }

function describe(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 423) {
      const m = e.retryAfterSeconds ? Math.ceil(e.retryAfterSeconds / 60) : null
      return `Account temporarily locked.${m ? ` Try again in ${m} minute${m === 1 ? '' : 's'}.` : ''}`
    }
    if (e.status === 429) return 'Too many attempts. Please wait a moment and try again.'
    if (e.status === 401) return e.message || 'Invalid credentials'
    return e.message
  }
  return 'Something went wrong. Please try again.'
}

export function LoginPage() {
  const { status, setUser } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const toast = useToast()
  const [step, setStep] = useState<Step>({ kind: 'creds' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string }>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [otpErr, setOtpErr] = useState(0)
  const reason = (loc.state as { reason?: string } | null)?.reason

  useEffect(() => { if (reason) setErr(null) }, [reason])
  if (status === 'authed') return <Navigate to="/" replace />

  const submitCreds = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    const p = credSchema.safeParse({ email, password })
    if (!p.success) {
      const f = p.error.flatten().fieldErrors
      setFieldErr({ email: f.email?.[0], password: f.password?.[0] })
      return
    }
    setFieldErr({})
    setBusy(true)
    try {
      const r = await authApi.login(p.data.email, p.data.password)
      setPassword('')
      if (r.step === 'totp_setup') {
        const qr = await QRCode.toDataURL(r.otpauthUrl, { margin: 1, width: 360, color: { dark: '#18181B', light: '#FFFFFF' } })
        setStep({ kind: 'setup', challengeToken: r.challengeToken, secret: r.secret, qr })
      } else setStep({ kind: 'totp', challengeToken: r.challengeToken })
    } catch (e2) {
      setErr(describe(e2))
    } finally { setBusy(false) }
  }

  const submitCode = async (code: string) => {
    if (step.kind === 'creds' || busy) return
    setErr(null)
    setBusy(true)
    try {
      const { user } = await authApi.totp(step.challengeToken, code)
      setUser(user)
      toast.success(`Welcome, ${user.name.split(' ')[0]}`)
      nav('/', { replace: true })
    } catch (e2) {
      setErr(e2 instanceof ApiError && e2.status === 401 ? 'That code is incorrect or expired. Try the latest code.' : describe(e2))
      setOtpErr((n) => n + 1)
      if (e2 instanceof ApiError && e2.code === 'CHALLENGE_EXPIRED') setStep({ kind: 'creds' })
    } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-app grid place-items-center p-6">
      <div className="w-full max-w-[1040px] min-h-[640px] bg-white rounded-[28px] border border-line shadow-[0_40px_80px_-40px_rgba(24,24,27,.25)] grid grid-cols-[1fr_1fr] overflow-hidden">
        <div className="relative bg-gradient-to-b from-zinc-50 to-white flex items-start justify-center border-r border-line/60 overflow-hidden">
          <div className="absolute inset-0 opacity-[0.5] [background-image:radial-gradient(#E4E4E7_1px,transparent_1px)] [background-size:18px_18px]" />
          <div className="relative -mt-2"><Ticket /></div>
        </div>

        <div className="flex flex-col justify-center px-14 py-12">
          <div className="max-w-[360px] w-full mx-auto text-center">
            <LogoMark className="h-14 w-14 mx-auto drop-shadow-[0_6px_14px_rgba(124,58,237,.25)]" />
            {step.kind === 'creds' && (
              <>
                <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-brand">Sign in to Cikka KYC</h1>
                <p className="text-ink-soft mt-1">Internal operations portal for PAN verification.</p>
              </>
            )}
            {step.kind === 'totp' && (
              <>
                <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-brand">Two-step verification</h1>
                <p className="text-ink-soft mt-1">Enter the 6-digit code from your authenticator app.</p>
              </>
            )}
            {step.kind === 'setup' && (
              <>
                <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-brand">Set up your authenticator</h1>
                <p className="text-ink-soft mt-1">Scan the QR with Google Authenticator, 1Password or Authy, then enter the code.</p>
              </>
            )}
            <div className="h-px bg-line my-7" />

            {reason && step.kind === 'creds' && !err && <div className="mb-4 rounded-xl bg-amber-50 text-amber-800 text-[12.5px] px-3 py-2.5 text-left" role="status">{reason}</div>}
            {err && <div className="mb-4 rounded-xl bg-red-50 text-red-700 text-[12.5px] px-3 py-2.5 text-left animate-fade-in" role="alert">{err}</div>}

            {step.kind === 'creds' && (
              <form onSubmit={submitCreds} className="text-left space-y-4" noValidate>
                <div>
                  <label className="label" htmlFor="email">Work email</label>
                  <input id="email" className="input h-11" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@cikka.in" aria-invalid={!!fieldErr.email} />
                  {fieldErr.email && <p className="text-red-600 text-[12px] mt-1">{fieldErr.email}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="password">Password</label>
                  <div className="relative">
                    <input id="password" className="input h-11 pr-10" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!fieldErr.password} />
                    <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-ink-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErr.password && <p className="text-red-600 text-[12px] mt-1">{fieldErr.password}</p>}
                </div>
                <button type="submit" disabled={busy} className="btn-dark w-full h-12 rounded-full text-[14px] mt-2">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}
                </button>
              </form>
            )}

            {step.kind === 'setup' && (
              <div className="space-y-5">
                <div className="flex items-center gap-4 text-left">
                  <img src={step.qr} alt="Authenticator QR code" className="h-36 w-36 rounded-xl border border-line p-1.5 bg-white" />
                  <div className="min-w-0">
                    <div className="label">Can’t scan? Enter this key</div>
                    <div className="font-mono text-[12.5px] break-all bg-zinc-50 border border-line rounded-lg px-2.5 py-2 select-all">{step.secret.replace(/(.{4})/g, '$1 ').trim()}</div>
                    <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => { void navigator.clipboard?.writeText(step.secret); toast.info('Key copied') }}><Copy className="h-3.5 w-3.5" />Copy key</button>
                  </div>
                </div>
                <div className="flex justify-center"><OtpInput key={otpErr} onComplete={submitCode} disabled={busy} error={otpErr > 0} /></div>
              </div>
            )}

            {step.kind === 'totp' && (
              <div className="flex justify-center"><OtpInput key={otpErr} onComplete={submitCode} disabled={busy} error={otpErr > 0} /></div>
            )}

            {step.kind !== 'creds' && (
              <div className="mt-6 flex items-center justify-center gap-3">
                {busy && <Loader2 className="h-4 w-4 animate-spin text-ink-soft" />}
                <button type="button" className="text-[12.5px] text-ink-soft hover:text-ink inline-flex items-center gap-1" onClick={() => { setStep({ kind: 'creds' }); setErr(null) }}>
                  <ArrowLeft className="h-3.5 w-3.5" />Use a different account
                </button>
              </div>
            )}

            <p className="mt-6 text-[12px] text-ink-muted flex items-center justify-center gap-1.5"><Info className="h-3.5 w-3.5" />Access is logged and monitored.</p>
            {USE_MOCKS && <p className="mt-2 text-[11.5px] text-amber-700">Mock mode: any email, password ≥ 4 chars, any 6-digit code except 000000.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
