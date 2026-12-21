import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../api/outreach'
import { setAuthLostHandler, tokenStore } from '../api/client'

type Ctx = {
  email: string | null
  status: 'loading' | 'authed' | 'anon'
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}
const AuthCtx = createContext<Ctx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [email, setEmail] = useState<string | null>(null)
  const [status, setStatus] = useState<Ctx['status']>('loading')

  const clear = useCallback(() => {
    tokenStore.clear(); qc.clear(); setEmail(null); setStatus('anon'); navigate('/login', { replace: true })
  }, [qc, navigate])

  useEffect(() => { setAuthLostHandler(clear) }, [clear])
  useEffect(() => {
    if (!tokenStore.get()) { setStatus('anon'); return }
    authApi.me().then((u) => { setEmail(u.email); setStatus('authed') }).catch(() => { tokenStore.clear(); setStatus('anon') })
  }, [])

  const login = useCallback(async (e: string, p: string) => {
    const r = await authApi.login(e, p)
    tokenStore.set(r.token); setEmail(r.email); setStatus('authed')
  }, [])

  const v = useMemo(() => ({ email, status, login, logout: clear }), [email, status, login, clear])
  return <AuthCtx.Provider value={v}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const c = useContext(AuthCtx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}
