import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, Copy, KeyRound, MailCheck, RotateCcw, Send, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { z } from 'zod'
import { teamApi, type InviteResult } from '../api/endpoints'
import type { PortalUser, Role } from '../api/types'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, EmptyState, ErrorState, Modal, TableSkeleton } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { ROLE_LABEL, useAuth } from '../auth/AuthContext'
import { fmtDateTime } from '../lib/time'
import { cn } from '../lib/cn'

const ROLES: Role[] = ['KYC_VIEWER', 'KYC_REVIEWER', 'KYC_ADMIN']
const ROLE_HINT: Record<Role, string> = {
  KYC_VIEWER: 'Read-only access to dashboards, batches and submissions.',
  KYC_REVIEWER: 'Review submissions, reveal PAN, export CSVs and upload TRACES results.',
  KYC_ADMIN: 'Everything a reviewer can do, plus manual overrides and team management.',
}
const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  name: z.string().trim().min(2, 'Name is required').max(80),
  role: z.enum(['KYC_VIEWER', 'KYC_REVIEWER', 'KYC_ADMIN']),
})

/** Result panel shared by "invite" and "resend invite". */
function InviteSent({ r, onDone }: { r: InviteResult; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  const sent = r.emailSent !== false
  const copy = () => {
    void navigator.clipboard?.writeText(`Portal: ${location.origin}/login\nEmail: ${r.user.email}\nTemporary password: ${r.tempPassword}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="animate-fade-in">
      <div className={cn('flex items-start gap-3 rounded-xl p-3.5 border', sent ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200')}>
        {sent ? <MailCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" /> : <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />}
        <div className="text-[13px]">
          <div className="font-semibold text-ink">{sent ? 'Invite email sent' : 'Email could not be sent'}</div>
          <div className="text-ink-soft mt-0.5">
            {sent
              ? <>We emailed <b className="text-ink">{r.user.email}</b> their sign-in link and temporary password.</>
              : <>Share the credentials below with <b className="text-ink">{r.user.email}</b> over a secure channel.{r.emailError ? ` (${r.emailError})` : ''}</>}
          </div>
        </div>
      </div>

      <ol className="mt-4 space-y-2 text-[12.5px] text-ink-soft">
        {[
          ['Sign in', 'with their email and the temporary password.'],
          ['Scan the QR code', 'with Google Authenticator, 1Password, Authy or similar.'],
          ['Enter the 6-digit code', '— required on every sign-in after that.'],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-2.5"><span className="h-5 w-5 shrink-0 rounded-full bg-brand-50 text-brand-700 grid place-items-center text-[11px] font-semibold">{i + 1}</span><span><b className="text-ink font-medium">{t}</b> {d}</span></li>
        ))}
      </ol>

      <div className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-zinc-50 p-3">
        <KeyRound className="h-4 w-4 text-brand shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] text-ink-muted">Temporary password · shown once</div>
          <code className="font-mono text-[13.5px] select-all break-all">{r.tempPassword}</code>
        </div>
        <button className="btn-ghost btn-sm" onClick={copy}>
          {copied ? <><Check className="h-3.5 w-3.5 text-emerald-600" />Copied</> : <><Copy className="h-3.5 w-3.5" />Copy</>}
        </button>
      </div>
      <div className="flex justify-end mt-5"><button className="btn-dark" onClick={onDone}>Done</button></div>
    </div>
  )
}

function InviteMember({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [f, setF] = useState({ email: '', name: '', role: 'KYC_REVIEWER' as Role })
  const [errs, setErrs] = useState<Record<string, string | undefined>>({})
  const [result, setResult] = useState<InviteResult | null>(null)
  const m = useMutation({
    mutationFn: teamApi.create,
    onSuccess: (r) => { setResult(r); qc.invalidateQueries({ queryKey: ['team'] }) },
    onError: (e) => toast.error('Could not send invite', errMsg(e)),
  })
  const close = () => { setF({ email: '', name: '', role: 'KYC_REVIEWER' }); setErrs({}); setResult(null); onClose() }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const p = schema.safeParse(f)
    if (!p.success) { const fe = p.error.flatten().fieldErrors; setErrs({ email: fe.email?.[0], name: fe.name?.[0] }); return }
    setErrs({}); m.mutate(p.data)
  }
  return (
    <Modal open={open} onClose={close} title={result ? `${result.user.name} invited` : 'Invite team member'}>
      {result ? <InviteSent r={result} onDone={close} /> : (
        <form onSubmit={submit} className="space-y-3.5" noValidate>
          <p className="text-[12.5px] text-ink-soft -mt-1">They’ll get an email with a sign-in link and a temporary password, then set up an authenticator app on first sign-in.</p>
          <div><label className="label" htmlFor="tm-name">Full name</label><input id="tm-name" autoFocus className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />{errs.name && <p className="text-red-600 text-[12px] mt-1">{errs.name}</p>}</div>
          <div><label className="label" htmlFor="tm-email">Work email</label><input id="tm-email" type="email" className="input" placeholder="name@cikka.club" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />{errs.email && <p className="text-red-600 text-[12px] mt-1">{errs.email}</p>}</div>
          <div>
            <span className="label">Role</span>
            <div className="grid gap-2" role="radiogroup">
              {ROLES.map((r) => (
                <button type="button" role="radio" aria-checked={f.role === r} key={r} onClick={() => setF({ ...f, role: r })}
                  className={cn('text-left rounded-xl border px-3 py-2.5 transition-all duration-150',
                    f.role === r ? 'border-brand bg-brand-50/60 ring-2 ring-brand/15' : 'border-line hover:border-zinc-300 hover:bg-zinc-50')}>
                  <div className="flex items-center justify-between"><span className="text-[13px] font-medium">{ROLE_LABEL[r]}</span>
                    <span className={cn('h-4 w-4 rounded-full border-2 transition-colors', f.role === r ? 'border-brand bg-brand shadow-[inset_0_0_0_2px_white]' : 'border-zinc-300')} /></div>
                  <div className="text-[11.5px] text-ink-muted mt-0.5">{ROLE_HINT[r]}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost" onClick={close}>Cancel</button>
            <button className="btn-primary" disabled={m.isPending}><Send className="h-4 w-4" />{m.isPending ? 'Sending invite…' : 'Send invite'}</button></div>
        </form>
      )}
    </Modal>
  )
}

function ResendInvite({ user, onClose }: { user: PortalUser | null; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [resetAuth, setResetAuth] = useState(true)
  const [result, setResult] = useState<InviteResult | null>(null)
  const m = useMutation({
    mutationFn: () => teamApi.resendInvite(user!.id, { resetAuthenticator: resetAuth }),
    onSuccess: (r) => { setResult(r); qc.invalidateQueries({ queryKey: ['team'] }) },
    onError: (e) => toast.error('Could not resend invite', errMsg(e)),
  })
  const close = () => { setResult(null); setResetAuth(true); onClose() }
  return (
    <Modal open={!!user} onClose={close} title={result ? 'New credentials issued' : 'Resend invite?'}>
      {result ? <InviteSent r={result} onDone={close} /> : (
        <div>
          <p className="text-[13px] text-ink-soft">
            A new temporary password will be emailed to <b className="text-ink">{user?.email}</b>. Their current password stops working and they’re signed out everywhere.
          </p>
          <label className="mt-4 flex items-start gap-3 rounded-xl border border-line p-3 cursor-pointer hover:bg-zinc-50 transition-colors">
            <input type="checkbox" className="mt-0.5 accent-[#7C3AED] h-4 w-4" checked={resetAuth} onChange={(e) => setResetAuth(e.target.checked)} />
            <span className="text-[12.5px]"><b className="font-medium text-ink">Reset authenticator</b><span className="block text-ink-muted">They’ll scan a new QR code on next sign-in. Use this if they lost their phone.</span></span>
          </label>
          <div className="flex justify-end gap-2 mt-5"><button className="btn-ghost" onClick={close}>Cancel</button>
            <button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}><RotateCcw className="h-4 w-4" />{m.isPending ? 'Sending…' : 'Resend invite'}</button></div>
        </div>
      )}
    </Modal>
  )
}

export function TeamPage() {
  const { user: me, can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [add, setAdd] = useState(false)
  const [confirm, setConfirm] = useState<PortalUser | null>(null)
  const [resend, setResend] = useState<PortalUser | null>(null)
  const q = useQuery({ queryKey: ['team'], queryFn: () => teamApi.list(), enabled: can('KYC_ADMIN') })
  const upd = useMutation({
    mutationFn: ({ id, b }: { id: string; b: { role?: Role; isActive?: boolean } }) => teamApi.update(id, b),
    onMutate: async ({ id, b }) => {
      await qc.cancelQueries({ queryKey: ['team'] })
      const prev = qc.getQueryData<{ items: PortalUser[] }>(['team'])
      if (prev) qc.setQueryData(['team'], { items: prev.items.map((u) => u.id === id ? { ...u, ...b } : u) })
      return { prev }
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(['team'], ctx.prev); toast.error('Update failed', errMsg(e)) },
    onSuccess: () => toast.success('Team member updated'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['team'] }),
  })
  if (!can('KYC_ADMIN')) return <Card className="mt-6"><EmptyState icon={Users} title="Admins only" body="You need the KYC Admin role to manage the team." /></Card>
  const items = q.data?.items ?? []
  const pending = items.filter((u) => !u.totpEnabled && u.isActive !== false).length
  return (
    <>
      <PageHeader title="Team" subtitle={q.data ? `${items.length} members${pending ? ` · ${pending} awaiting first sign-in` : ''}` : 'Portal users and their roles.'}
        right={<button className="btn-primary" onClick={() => setAdd(true)}><UserPlus className="h-4 w-4" />Invite member</button>} />
      <Card className="overflow-hidden pt-4">
        <div className="mx-4 mb-4 rounded-xl border border-line overflow-hidden">
          {q.isLoading ? <TableSkeleton rows={5} cols={6} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !items.length ? (
            <EmptyState icon={Users} title="No team members yet" body="Invite reviewers to start working through PAN batches." />
          ) : (
            <table className="w-full">
              <thead><tr><th className="th">Member</th><th className="th">Role</th><th className="th">Authenticator</th><th className="th">Last sign-in</th><th className="th">Status</th><th className="th text-right">Actions</th></tr></thead>
              <tbody>
                {items.map((u) => {
                  const self = u.id === me?.id
                  const active = u.isActive !== false
                  return (
                    <tr key={u.id} className={cn('group hover:bg-zinc-50/70 transition-opacity', !active && 'opacity-60')}>
                      <td className="td"><div className="flex items-center gap-2.5"><div className="h-8 w-8 rounded-full bg-brand-tint text-brand-700 grid place-items-center text-[11.5px] font-semibold">{u.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</div><div><div className="font-medium">{u.name}{self && <span className="text-ink-muted font-normal"> (you)</span>}</div><div className="text-[12px] text-ink-soft">{u.email}</div></div></div></td>
                      <td className="td">
                        <select className="input h-8 w-[130px] text-[12.5px]" value={u.role} disabled={self || !active || upd.isPending} onChange={(e) => upd.mutate({ id: u.id, b: { role: e.target.value as Role } })} aria-label={`Role for ${u.name}`}>
                          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                        </select>
                      </td>
                      <td className="td">{u.totpEnabled
                        ? <span className="chip bg-emerald-50 text-emerald-700"><ShieldCheck className="h-3 w-3" />Enrolled</span>
                        : <span className="chip bg-amber-50 text-amber-700">Invite pending</span>}</td>
                      <td className="td text-ink-soft">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never'}</td>
                      <td className="td">{active ? <span className="chip bg-emerald-50 text-emerald-700">Active</span> : <span className="chip bg-zinc-100 text-ink-soft">Deactivated</span>}</td>
                      <td className="td text-right whitespace-nowrap">
                        {!self && active && <button className="btn-ghost btn-sm" onClick={() => setResend(u)}><RotateCcw className="h-3.5 w-3.5" />Resend invite</button>}
                        {!self && (active
                          ? <button className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm(u)}>Deactivate</button>
                          : <button className="btn-ghost btn-sm" onClick={() => upd.mutate({ id: u.id, b: { isActive: true } })}>Reactivate</button>)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      <InviteMember open={add} onClose={() => setAdd(false)} />
      <ResendInvite user={resend} onClose={() => setResend(null)} />
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Deactivate member?">
        <p className="text-[13px] text-ink-soft">{confirm?.name} ({confirm?.email}) will be signed out and lose access immediately. You can reactivate them later.</p>
        <div className="flex justify-end gap-2 mt-5"><button className="btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn-danger" onClick={() => { if (confirm) upd.mutate({ id: confirm.id, b: { isActive: false } }); setConfirm(null) }}>Deactivate</button></div>
      </Modal>
    </>
  )
}
