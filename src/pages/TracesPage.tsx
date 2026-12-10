import { useRef, useState, type DragEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import Papa from 'papaparse'
import { AlertCircle, CheckCircle2, FileSpreadsheet, History, RotateCcw, UploadCloud, X } from 'lucide-react'
import { batchesApi, tracesApi } from '../api/endpoints'
import type { UploadSummary } from '../api/types'
import { errMsg } from '../api/errors'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, EmptyState, ErrorState, Stat, TableSkeleton } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../auth/AuthContext'
import { fmtDateTime, istToday, addDays } from '../lib/time'
import { cn } from '../lib/cn'

const MAX = 5 * 1024 * 1024
type Preview = { file: File; columns: string[]; rows: string[][]; totalRows: number }

function validate(f: File): string | null {
  if (!/\.csv$/i.test(f.name)) return 'Only .csv files are accepted'
  if (f.type && !['text/csv', 'application/vnd.ms-excel', 'text/plain', 'application/csv', ''].includes(f.type)) return `Unexpected file type (${f.type})`
  if (f.size === 0) return 'File is empty'
  if (f.size > MAX) return `File is ${(f.size / 1048576).toFixed(1)} MB — max 5 MB`
  return null
}

function UploadResult({ u, onReset }: { u: UploadSummary; onReset: () => void }) {
  return (
    <Card className="animate-pop-in">
      <CardHeader icon={CheckCircle2} title="Upload processed" subtitle={`${u.fileName}${u.batchId ? ` · ${u.batchId}` : ''} · ${fmtDateTime(u.uploadedAt)}`}
        right={<button className="btn-ghost btn-sm" onClick={onReset}><RotateCcw className="h-3.5 w-3.5" />Upload another</button>} />
      <div className="grid grid-cols-5 gap-3 px-5 pb-5">
        <Stat label="Rows" value={u.rows} />
        <Stat label="Verified" value={<span className="text-emerald-600">{u.verified}</span>} />
        <Stat label="Failed" value={<span className="text-red-600">{u.failed}</span>} />
        <Stat label="Unmatched" value={<span className="text-orange-600">{u.unmatched}</span>} />
        <Stat label="Already processed" value={u.alreadyProcessed} />
      </div>
      {u.errors.length > 0 && (
        <div className="px-5 pb-5">
          <div className="text-[12.5px] font-medium mb-2 flex items-center gap-1.5"><AlertCircle className="h-4 w-4 text-red-500" />{u.errors.length} row error{u.errors.length === 1 ? '' : 's'}</div>
          <div className="rounded-xl border border-line max-h-64 overflow-auto">
            <table className="w-full"><thead className="sticky top-0"><tr><th className="th w-20">Row</th><th className="th">Message</th></tr></thead>
              <tbody>{u.errors.map((e, i) => <tr key={i}><td className="td tabular-nums">{e.row}</td><td className="td whitespace-normal">{e.message}</td></tr>)}</tbody></table>
          </div>
        </div>
      )}
    </Card>
  )
}

export function TracesPage() {
  const [sp] = useSearchParams()
  const qc = useQueryClient()
  const toast = useToast()
  const { can } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [batchId, setBatchId] = useState(sp.get('batchId') ?? '')
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<UploadSummary | null>(null)

  const history = useQuery({ queryKey: ['uploads'], queryFn: () => tracesApi.uploads() })
  // batch options: last 3 days
  const dates = [istToday(), addDays(istToday(), -1), addDays(istToday(), -2)]
  const batchOpts = useQuery({
    queryKey: ['batches', 'recent', dates[0]],
    queryFn: async () => (await Promise.all(dates.map((d) => batchesApi.byDate(d)))).flatMap((r) => r.items),
  })

  const up = useMutation({
    mutationFn: () => tracesApi.upload(preview!.file, batchId || undefined, setProgress),
    onSuccess: ({ upload }) => {
      setResult(upload); setPreview(null); setProgress(0)
      toast.success('TRACES result uploaded', `${upload.verified} verified · ${upload.failed} failed`)
      for (const k of ['uploads', 'submissions', 'submission', 'stats', 'batches', 'batch']) qc.invalidateQueries({ queryKey: [k] })
    },
    onError: (e) => { setProgress(0); toast.error('Upload failed', errMsg(e)) },
  })

  const take = (f: File | undefined) => {
    setErr(null); setResult(null)
    if (!f) return
    const v = validate(f)
    if (v) { setErr(v); return }
    Papa.parse<string[]>(f, {
      skipEmptyLines: true,
      worker: false,
      complete: (res) => {
        const data = res.data
        if (!data.length) { setErr('CSV has no rows'); return }
        const [head, ...rest] = data
        setPreview({ file: f, columns: head.map((h) => String(h).trim()), rows: rest.slice(0, 10), totalRows: rest.length })
      },
      error: (e) => setErr(`Could not parse CSV: ${e.message}`),
    })
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files?.[0]) }

  return (
    <>
      <PageHeader title="TRACES Uploads" subtitle="Upload the bulk PAN-verification result CSV downloaded from TRACES to reconcile submissions." />
      <div className="space-y-5">
        {result ? <UploadResult u={result} onReset={() => setResult(null)} /> : !can('KYC_REVIEWER') ? (
          <Card><EmptyState icon={UploadCloud} title="Uploads need Reviewer access" body="Your role can view upload history but cannot upload TRACES results." /></Card>
        ) : !preview ? (
          <Card className="p-5">
            <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
              onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }}
              className={cn('rounded-2xl border-2 border-dashed py-14 flex flex-col items-center text-center cursor-pointer transition-all duration-200', drag ? 'border-brand bg-brand-50 scale-[1.005]' : 'border-zinc-200 hover:border-brand/50 hover:bg-zinc-50/60')}>
              <div className="h-12 w-12 rounded-2xl bg-brand-tint text-brand grid place-items-center"><UploadCloud className="h-6 w-6" /></div>
              <div className="font-medium mt-3">Drop the TRACES result CSV here</div>
              <div className="text-[12.5px] text-ink-soft mt-1">or click to browse · .csv only · max 5 MB</div>
              <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { take(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            {err && <div className="mt-3 rounded-xl bg-red-50 text-red-700 text-[12.5px] px-3 py-2.5 flex items-center gap-2" role="alert"><AlertCircle className="h-4 w-4" />{err}</div>}
          </Card>
        ) : (
          <Card className="animate-pop-in">
            <CardHeader icon={FileSpreadsheet} title={preview.file.name} subtitle={`${preview.totalRows.toLocaleString('en-IN')} data rows · ${preview.columns.length} columns · ${(preview.file.size / 1024).toFixed(1)} KB`}
              right={<button className="p-1.5 rounded-lg text-ink-muted hover:bg-zinc-100" onClick={() => setPreview(null)} aria-label="Remove file" disabled={up.isPending}><X className="h-4 w-4" /></button>} />
            <div className="px-5">
              <div className="text-[12px] text-ink-soft mb-1.5">Detected columns</div>
              <div className="flex flex-wrap gap-1.5 mb-4">{preview.columns.map((c, i) => <span key={i} className="chip bg-brand-tint text-brand-700 font-mono">{c || `(col ${i + 1})`}</span>)}</div>
              <div className="rounded-xl border border-line overflow-auto max-h-[340px]">
                <table className="w-full"><thead className="sticky top-0"><tr><th className="th w-12">#</th>{preview.columns.map((c, i) => <th key={i} className="th font-mono">{c}</th>)}</tr></thead>
                  <tbody>{preview.rows.map((r, i) => <tr key={i}><td className="td text-ink-muted tabular-nums">{i + 2}</td>{preview.columns.map((_, j) => <td key={j} className="td font-mono text-[12px]">{r[j] ?? ''}</td>)}</tr>)}</tbody></table>
              </div>
              <div className="text-[11.5px] text-ink-muted mt-1.5">Showing first {Math.min(10, preview.rows.length)} rows (preview only — the server validates every row).</div>
            </div>
            <div className="flex items-end gap-3 px-5 py-5">
              <div>
                <label className="label" htmlFor="batch">Batch (optional)</label>
                <select id="batch" className="input h-9 w-[260px]" value={batchId} onChange={(e) => setBatchId(e.target.value)} disabled={up.isPending}>
                  <option value="">Auto-match by reference</option>
                  {batchId && !batchOpts.data?.some((b) => b.id === batchId) && <option value={batchId}>{batchId}</option>}
                  {batchOpts.data?.filter((b) => b.counts.total > 0).map((b) => <option key={b.id} value={b.id}>{b.id} · {b.label} ({b.counts.total})</option>)}
                </select>
              </div>
              <div className="flex-1">
                {up.isPending && (
                  <div>
                    <div className="flex justify-between text-[12px] text-ink-soft mb-1"><span>{progress < 100 ? 'Uploading…' : 'Processing on server…'}</span><span className="tabular-nums">{progress}%</span></div>
                    <div className="h-2 rounded-full bg-zinc-100 overflow-hidden"><div className="h-full bg-brand rounded-full transition-[width] duration-200" style={{ width: `${progress}%` }} /></div>
                  </div>
                )}
              </div>
              <button className="btn-ghost" onClick={() => setPreview(null)} disabled={up.isPending}>Cancel</button>
              <button className="btn-primary" onClick={() => up.mutate()} disabled={up.isPending}><UploadCloud className="h-4 w-4" />{up.isPending ? 'Uploading…' : 'Confirm & upload'}</button>
            </div>
          </Card>
        )}

        <Card className="overflow-hidden">
          <CardHeader icon={History} title="Upload history" subtitle="Most recent first" />
          {history.isLoading ? <TableSkeleton rows={5} cols={7} /> : history.isError ? <ErrorState error={history.error} onRetry={() => history.refetch()} /> : !history.data?.items.length ? (
            <EmptyState icon={UploadCloud} title="No uploads yet" body="Once you upload a TRACES result file, it will appear here with its reconciliation summary." />
          ) : (
            <div className="mx-4 mb-4 rounded-xl border border-line overflow-x-auto">
              <table className="w-full">
                <thead><tr><th className="th">File</th><th className="th">Batch</th><th className="th">Uploaded</th><th className="th">By</th><th className="th text-right">Rows</th><th className="th text-right">Verified</th><th className="th text-right">Failed</th><th className="th text-right">Unmatched</th><th className="th text-right">Errors</th></tr></thead>
                <tbody>
                  {history.data.items.map((u) => (
                    <tr key={u.id} className="hover:bg-zinc-50/70 cursor-pointer" onClick={() => setResult(u)} title="View summary">
                      <td className="td font-medium max-w-[260px] truncate">{u.fileName}</td>
                      <td className="td font-mono text-[12px] text-ink-soft">{u.batchId ?? '—'}</td>
                      <td className="td text-ink-soft">{fmtDateTime(u.uploadedAt)}</td>
                      <td className="td text-ink-soft">{u.uploadedBy}</td>
                      <td className="td text-right tabular-nums">{u.rows}</td>
                      <td className="td text-right tabular-nums text-emerald-700">{u.verified}</td>
                      <td className="td text-right tabular-nums text-red-600">{u.failed}</td>
                      <td className="td text-right tabular-nums">{u.unmatched}</td>
                      <td className="td text-right tabular-nums">{u.errors.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  )
}
