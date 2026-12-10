import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../api/endpoints'
import { setAuthLostHandler } from '../api/client'
import type { PortalUser, Role } from '../api/types'

const RANK: Record<Role, number> = { KYC_VIEWER: 1, KYC_REVIEWER: 2, KYC_ADMIN: 3 }
export const ROLE_LABEL: Record<Role, string> = { KYC_VIEWER: 'Viewer', KYC_REVIEWER: 'Reviewer', KYC_ADMIN: 'Admin' }
const IDLE_MS = 15 * 60 * 1000

type Ctx = {
  user: PortalUser | null
  status: 'loading' | 'authed' | 'anon'
  setUser: (u: PortalUser) => void
  logout: (reason?: string) => Promise<void>
  can: (min: Role) => boolean
  sessionStartedAt: number | null
}
const AuthCtx = createContext<Ctx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [user, setUserState] = useState<PortalUser | null>(null)
  const [status, setStatus] = useState<Ctx['status']>('loading')
  const [sessionStartedAt, setStarted] = useState<number | null>(null)

  const clearLocal = useCallback((reason?: string) => {
    qc.cancelQueries()
    qc.clear()
    setUserState(null)
    setStatus('anon')
    setStarted(null)
    navigate('/login', { replace: true, state: reason ? { reason } : undefined })
  }, [qc, navigate])

  useEffect(() => {
    setAuthLostHandler(() => clearLocal('Your session expired. Please sign in again.'))
  }, [clearLocal])

  useEffect(() => {
    let alive = true
    authApi.me()
      .then(({ user: u }) => { if (alive) { setUserState(u); setStatus('authed'); setStarted(Date.now()) } })
      .catch(() => { if (alive) { setStatus('anon') } })
    return () => { alive = false }
  }, [])

  const setUser = useCallback((u: PortalUser) => { setUserState(u); setStatus('authed'); setStarted(Date.now()) }, [])

  const logout = useCallback(async (reason?: string) => {
    try { await authApi.logout() } catch { /* ignore */ }
    clearLocal(reason)
  }, [clearLocal])

  // Idle timeout
  const last = useRef(Date.now())
  useEffect(() => {
    if (status !== 'authed') return
    last.current = Date.now()
    const bump = () => { last.current = Date.now() }
    const evs = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'] as const
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => {
      if (Date.now() - last.current > IDLE_MS) logout('You were signed out after 15 minutes of inactivity.')
    }, 15000)
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t) }
  }, [status, logout])

  const can = useCallback((min: Role) => !!user && RANK[user.role] >= RANK[min], [user])
  const v = useMemo(() => ({ user, status, setUser, logout, can, sessionStartedAt }), [user, status, setUser, logout, can, sessionStartedAt])
  return <AuthCtx.Provider value={v}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const c = useContext(AuthCtx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}
