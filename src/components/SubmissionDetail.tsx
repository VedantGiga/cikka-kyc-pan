import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Gavel, MessageSquarePlus, ShieldAlert, XCircle } from 'lucide-react'
import { z } from 'zod'
import { submissionsApi } from '../api/endpoints'
import type { Submission, SubmissionAction, TimelineEvent } from '../api/types'
import { errMsg } from '../api/errors'
import { useAuth } from '../auth/AuthContext'
import { fmtDateTime } from '../lib/time'
import { Modal, Skeleton, SlideOver, ErrorState } from './ui/primitives'
import { StatusPill, TracesPill } from './ui/StatusPill'
import { useToast } from './ui/Toast'

const reasonSchema = z.string().trim().min(5, 'Please give a reason (min 5 characters)').max(500)

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-line last:border-0">
      <div className="text-[12.5px] text-ink-soft shrink-0">{label}</div>
      <div className="text-[13px] text-right min-w-0 break-words">{children}</div>
    </div>
  )
}

function PanReveal({ id, masked }: { id: string; masked: string }) {
  const { can } = useAuth()
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const [pan, setPan] = useState<string | null>(null)
  const [left, setLeft] = useState(0)
  const timer = useRef<number>()
  useEffect(() => () => window.clearInterval(timer.current), [])
  useEffect(() => { setPan(null); window.clearInterval(timer.current) }, [id])

  const m = useMutation({
    mutationFn: () => submissionsApi.reveal(id),
    onSuccess: ({ pan: p }) => {
      setConfirm(false)
      setPan(p)
      setLeft(30)
      window.clearInterval(timer.current)
      timer.current = window.setInterval(() => {
        setLeft((l) => {
          if (l <= 1) { window.clearInterval(timer.current); setPan(null); return 0 }
          return l - 1
        })
      }, 1000)
    },
    onError: (e) => { setConfirm(false); toast.error('Could not reveal PAN', errMsg(e)) },
  })
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="font-mono tracking-[0.08em] text-[13.5px]" aria-live="polite">{pan ?? masked}</span>
      {pan ? (
        <button className="btn-ghost btn-sm !h-7" onClick={() => { window.clearInterval(timer.current); setPan(null) }}><EyeOff className="h-3.5 w-3.5" />Hide · {left}s</button>
      ) : can('KYC_REVIEWER') ? (
        <button className="btn-ghost btn-sm !h-7" onClick={() => setConfirm(true)}><Eye className="h-3.5 w-3.5" />Reveal PAN</button>
      ) : null}
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Reveal full PAN?">
        <p className="text-ink-soft text-[13px]">This action is logged with your identity, IP address and time. The PAN will be shown for 30 seconds and then re-masked. Do not copy it outside approved systems.</p>
        <div className="flex justify-end gap-2 mt-5">
          <button className="btn-ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button className="btn-primary" data-autofocus disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? 'Revealing…' : 'Reveal PAN'}</button>
        </div>
      </Modal>
    </div>
  )
}

function Timeline({ items }: { items: TimelineEvent[] }) {
  if (!items.length) return <p className="text-[12.5px] text-ink-muted">No events yet.</p>
  return (
    <ol className="relative ml-1.5">
      {items.map((t, i) => (
        <li key={i} className="relative pl-5 pb-4 last:pb-0">
          {i < items.length - 1 && <span className="absolute left-[3px] top-3 bottom-0 w-px bg-line" />}
          <span className="absolute left-0 top-[5px] h-[7px] w-[7px] rounded-full bg-brand ring-4 ring-brand-tint" />
          <div className="text-[12.5px] font-medium">{t.action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</div>
          <div className="text-[11.5px] text-ink-muted">{fmtDateTime(t.at)}{t.actor ? ` · ${t.actor}` : ''}</div>
          {t.detail && <div className="text-[12px] text-ink-soft mt-0.5">{t.detail}</div>}
        </li>
      ))}
    </ol>
  )
}

type Dialog = null | { kind: 'reject' } | { kind: 'note' } | { kind: 'override'; result: 'VALID' | 'INVALID' }

export function SubmissionDetail({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { can } = useAuth()
  const [dlg, setDlg] = useState<Dialog>(null)
  const [text, setText] = useState('')
  const [textErr, setTextErr] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['submission', id], queryFn: () => submissionsApi.get(id!), enabled: !!id })

  const apply = (s: Submission) => {
    qc.setQueryData(['submission', id], (old: { submission: Submission; timeline: TimelineEvent[] } | undefined) => old ? { ...old, submission: s } : old)
    qc.invalidateQueries({ queryKey: ['submission', id] })
    qc.invalidateQueries({ queryKey: ['submissions'] })
    qc.invalidateQueries({ queryKey: ['stats'] })
    qc.invalidateQueries({ queryKey: ['batches'] })
  }
  const act = useMutation({
    mutationFn: (b: SubmissionAction) => submissionsApi.act(id!, b),
    onSuccess: ({ submission }, b) => { apply(submission); setDlg(null); toast.success(b.action === 'review' ? 'Marked as reviewed' : b.action === 'reject' ? 'Submission rejected' : 'Note added') },
    onError: (e) => toast.error('Action failed', errMsg(e)),
  })
  const ovr = useMutation({
    mutationFn: (b: { result: 'VALID' | 'INVALID'; reason: string }) => submissionsApi.override(id!, b.result, b.reason),
    onSuccess: ({ submission }) => { apply(submission); setDlg(null); toast.success('Manual override applied') },
    onError: (e) => toast.error('Override failed', errMsg(e)),
  })

  const openDlg = (d: Dialog) => { setText(''); setTextErr(null); setDlg(d) }
  const submitDlg = () => {
    if (!dlg) return
    const p = dlg.kind === 'note' ? z.string().trim().min(1, 'Note cannot be empty').max(1000).safeParse(text) : reasonSchema.safeParse(text)
    if (!p.success) { setTextErr(p.error.issues[0]?.message ?? 'Invalid'); return }
    if (dlg.kind === 'reject') act.mutate({ action: 'reject', reason: p.data })
    else if (dlg.kind === 'note') act.mutate({ action: 'note', note: p.data })
    else ovr.mutate({ result: dlg.result, reason: p.data })
  }

  const s = q.data?.submission
  const final = s && ['VERIFIED', 'REJECTED'].includes(s.status)
  const footer = s && (
    <div className="flex flex-wrap items-center gap-2">
      {can('KYC_REVIEWER') && s.status === 'PENDING_REVIEW' && <button className="btn-primary btn-sm" disabled={act.isPending} onClick={() => act.mutate({ action: 'review' })}><CheckCircle2 className="h-3.5 w-3.5" />Mark reviewed</button>}
      {can('KYC_REVIEWER') && !final && <button className="btn-ghost btn-sm text-red-600" onClick={() => openDlg({ kind: 'reject' })}><XCircle className="h-3.5 w-3.5" />Reject</button>}
      {can('KYC_REVIEWER') && <button className="btn-ghost btn-sm" onClick={() => openDlg({ kind: 'note' })}><MessageSquarePlus className="h-3.5 w-3.5" />Add note</button>}
      {can('KYC_ADMIN') && (
        <div className="ml-auto flex gap-2">
          <button className="btn-ghost btn-sm" onClick={() => openDlg({ kind: 'override', result: 'VALID' })}><Gavel className="h-3.5 w-3.5" />Override VALID</button>
          <button className="btn-ghost btn-sm" onClick={() => openDlg({ kind: 'override', result: 'INVALID' })}>INVALID</button>
        </div>
      )}
      {!can('KYC_REVIEWER') && <span className="text-[12px] text-ink-muted">Read-only access</span>}
    </div>
  )

  return (
    <SlideOver open={!!id} onClose={onClose} title={s ? (s.fullName || 'Waiting for name') : 'Submission'} footer={footer}>
      {q.isLoading && <div className="p-6 space-y-3">{Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-5" />)}</div>}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {s && (
        <div className="p-6 space-y-6">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusPill status={s.status} />
            {s.riskFlag && <span className="chip bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200"><ShieldAlert className="h-3 w-3" />Risk flagged</span>}
            <span className="chip bg-zinc-100 text-ink-soft">Attempt {s.attempt}</span>
            <span className="ml-auto font-mono text-[11.5px] text-ink-muted">{s.id}</span>
          </div>

          {s.riskReasons.length > 0 && (
            <div className="rounded-xl bg-orange-50/70 border border-orange-100 p-3">
              <div className="text-[12px] font-medium text-orange-800 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" />Risk reasons</div>
              <div className="flex flex-wrap gap-1.5 mt-2">{s.riskReasons.map((r) => <span key={r} className="chip bg-white text-orange-800 ring-1 ring-inset ring-orange-200">{r === 'NAME_INITIAL_MISMATCH' ? 'Surname initial ≠ PAN 5th letter' : r}</span>)}</div>
            </div>
          )}

          <section>
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1">Identity</h3>
            <Row label="Name">{s.fullName || <span className="text-ink-muted">Waiting for name from the card fetch</span>}</Row>
            <Row label="Date of birth"><span className="tabular-nums">{s.dob}</span></Row>
            <Row label="PAN"><PanReveal id={s.id} masked={s.panMasked} /></Row>
            <Row label="Phone"><span className="font-mono">{s.phoneMasked ?? '—'}</span></Row>
            <Row label="Batch"><span className="font-mono text-[12.5px]">{s.batchId}</span></Row>
          </section>

          <section>
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1">Verification</h3>
            <Row label="TRACES result"><TracesPill result={s.tracesResult} /></Row>
            <Row label="Reason">{s.tracesReason ?? '—'}</Row>
            <Row label="Submitted">{fmtDateTime(s.submittedAt)}</Row>
            <Row label="Reviewed">{s.reviewedAt ? `${fmtDateTime(s.reviewedAt)}${s.reviewedBy ? ` · ${s.reviewedBy}` : ''}` : '—'}</Row>
            <Row label="Exported">{fmtDateTime(s.exportedAt)}</Row>
            <Row label="Verified">{fmtDateTime(s.verifiedAt)}</Row>
            <Row label="Bonus credited">{s.bonusCreditedAt ? <span className="text-emerald-700">{fmtDateTime(s.bonusCreditedAt)} · ₹50 + 300 CI Points</span> : '—'}</Row>
          </section>

          {s.notes && (
            <section>
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-2">Notes</h3>
              <p className="text-[13px] whitespace-pre-wrap rounded-xl bg-zinc-50 border border-line p-3">{s.notes}</p>
            </section>
          )}

          <section>
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-3">Timeline</h3>
            <Timeline items={q.data?.timeline ?? []} />
          </section>
        </div>
      )}

      <Modal open={!!dlg} onClose={() => setDlg(null)}
        title={dlg?.kind === 'reject' ? 'Reject submission' : dlg?.kind === 'note' ? 'Add note' : `Manual override → ${dlg?.kind === 'override' ? dlg.result : ''}`}>
        {dlg?.kind === 'override' && <p className="text-[12.5px] text-ink-soft mb-3">This overrides the TRACES outcome{dlg.result === 'VALID' ? ' and may credit the verification bonus (₹50 + 300 CI Points)' : ''}. It is logged and visible to auditors.</p>}
        {dlg?.kind === 'reject' && <p className="text-[12.5px] text-ink-soft mb-3">The user will be asked to resubmit. The reason is shown in the audit log.</p>}
        <label className="label" htmlFor="dlg-text">{dlg?.kind === 'note' ? 'Note' : 'Reason (required)'}</label>
        <textarea id="dlg-text" data-autofocus className="input h-24 py-2 resize-none" value={text} onChange={(e) => { setText(e.target.value); setTextErr(null) }} maxLength={1000} />
        {textErr && <p className="text-red-600 text-[12px] mt-1">{textErr}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <button className="btn-ghost" onClick={() => setDlg(null)}>Cancel</button>
          <button className={dlg?.kind === 'reject' || (dlg?.kind === 'override' && dlg.result === 'INVALID') ? 'btn-danger' : 'btn-primary'} disabled={act.isPending || ovr.isPending} onClick={submitDlg}>
            {dlg?.kind === 'reject' ? 'Reject' : dlg?.kind === 'note' ? 'Save note' : 'Confirm override'}
          </button>
        </div>
      </Modal>
    </SlideOver>
  )
}
