import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from 'recharts'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BadgeCheck, CalendarClock, Clock, Download, FileOutput, Gift, PieChart as PieIcon, RefreshCw, TrendingUp } from 'lucide-react'
import { statsApi } from '../api/endpoints'
import type { Stats } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { greeting, fmtTime, fmtDate } from '../lib/time'
import { Card, CardHeader, EmptyState, ErrorState, Skeleton, TableSkeleton } from '../components/ui/primitives'
import { BatchPill, STATUS_COLOR, STATUS_LABEL } from '../components/ui/StatusPill'
import { useExportBatch } from '../hooks/useExport'
import { cn } from '../lib/cn'

const ANIMATE = typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Delta({ v, invert = false }: { v: number; invert?: boolean }) {
  const good = invert ? v <= 0 : v >= 0
  const Icon = v >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('chip', good ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600')} title="vs yesterday">
      <Icon className="h-3 w-3" />{v > 0 ? '+' : ''}{Number.isFinite(v) ? v.toFixed(Math.abs(v) < 10 ? 1 : 0) : '0'}%
    </span>
  )
}

function Spark({ data, kind, color }: { data: number[]; kind: 'bar' | 'line'; color: string }) {
  const d = data.map((v, i) => ({ i, v }))
  return (
    <div className="h-10 w-[72px]" aria-hidden>
      <ResponsiveContainer>
        {kind === 'bar'
          ? <BarChart data={d} barCategoryGap={2}><Bar dataKey="v" fill={color} radius={[2, 2, 0, 0]} isAnimationActive={false} /></BarChart>
          : <AreaChart data={d}><Area dataKey="v" stroke={color} strokeWidth={2} fill="none" type="monotone" isAnimationActive={false} /></AreaChart>}
      </ResponsiveContainer>
    </div>
  )
}

function Tile({ icon: Icon, label, value, delta, spark, kind, invert }: { icon: typeof Clock; label: string; value: number; delta: number; spark: number[]; kind: 'bar' | 'line'; invert?: boolean }) {
  return (
    <Card className="p-4 hover:shadow-pop transition-shadow duration-200">
      <div className="flex items-center gap-2 text-[13px] font-medium"><Icon className="h-4 w-4 text-ink-soft" />{label}<Delta v={delta} invert={invert} /></div>
      <div className="flex items-end justify-between mt-3">
        <div className="text-[32px] leading-none font-semibold tracking-[-0.03em] tabular-nums">{value.toLocaleString('en-IN')}</div>
        <Spark data={spark} kind={kind} color="#7C3AED" />
      </div>
    </Card>
  )
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { value: number; dataKey: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  const sub = payload.find((p) => p.dataKey === 'submissions')?.value ?? 0
  const ver = payload.find((p) => p.dataKey === 'verified')?.value ?? 0
  const pct = sub ? Math.round((ver / sub) * 100) : 0
  return (
    <div className="card shadow-pop px-3.5 py-3 min-w-[170px]">
      <div className="flex items-center justify-between gap-4 text-[12.5px] font-medium">{fmtDate(label)}<span className="chip bg-emerald-50 text-emerald-700">{pct}%</span></div>
      <div className="mt-2 space-y-1 text-[12px]">
        <div className="flex justify-between gap-6"><span className="text-ink-soft">Submissions</span><b className="tabular-nums">{sub}</b></div>
        <div className="flex justify-between gap-6"><span className="text-ink-soft">Verified</span><b className="tabular-nums">{ver}</b></div>
      </div>
      <div className="h-1.5 rounded-full bg-zinc-100 mt-2 overflow-hidden"><div className="h-full bg-brand rounded-full" style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

function TrendCard({ data, days, setDays }: { data: Stats | undefined; days: number; setDays: (d: number) => void }) {
  return (
    <Card className="col-span-8">
      <CardHeader icon={TrendingUp} title="Submissions vs Verified" subtitle="Daily PAN submissions and TRACES-verified outcomes (IST)"
        right={
          <select className="input h-8 w-auto pr-8 text-[12.5px]" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range">
            <option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
          </select>
        } />
      <div className="h-[290px] px-3 pb-4">
        {!data ? <Skeleton className="h-full w-full rounded-xl" /> : (
          <ResponsiveContainer>
            <AreaChart data={data.series} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="gSub" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7C3AED" stopOpacity={0.28} /><stop offset="100%" stopColor="#7C3AED" stopOpacity={0.02} /></linearGradient>
                <linearGradient id="gVer" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10B981" stopOpacity={0.18} /><stop offset="100%" stopColor="#10B981" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid stroke="#EFEFF2" vertical={false} />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#A1A1AA' }} tickFormatter={(d: string) => d.slice(8)} minTickGap={16} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#A1A1AA' }} allowDecimals={false} />
              <Tooltip content={<ChartTip />} cursor={{ stroke: '#7C3AED', strokeDasharray: '3 3' }} />
              <Area type="monotone" dataKey="submissions" stroke="#7C3AED" strokeWidth={2} fill="url(#gSub)" activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={ANIMATE} animationDuration={500} />
              <Area type="monotone" dataKey="verified" stroke="#10B981" strokeWidth={2} fill="url(#gVer)" activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={ANIMATE} animationDuration={500} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  )
}

function DonutCard({ data }: { data: Stats | undefined }) {
  const split = data?.statusSplit.filter((s) => s.count > 0) ?? []
  const total = split.reduce((a, b) => a + b.count, 0)
  return (
    <Card className="col-span-4">
      <CardHeader icon={PieIcon} title="Status split" subtitle={`All submissions · last ${data?.series.length ?? 30} days`} />
      {!data ? <div className="px-5 pb-5"><Skeleton className="h-44 w-44 rounded-full mx-auto" /><Skeleton className="h-16 mt-4" /></div> : total === 0 ? <EmptyState title="No submissions yet" /> : (
        <div className="px-5 pb-5">
          <div className="relative h-[190px]">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={split} dataKey="count" nameKey="status" innerRadius={62} outerRadius={86} paddingAngle={2} cornerRadius={6} stroke="none" isAnimationActive={ANIMATE} animationDuration={500}>
                  {split.map((s) => <Cell key={s.status} fill={STATUS_COLOR[s.status]} />)}
                </Pie>
                <Tooltip formatter={(v: number, n: string) => [v.toLocaleString('en-IN'), STATUS_LABEL[n as keyof typeof STATUS_LABEL] ?? n]} contentStyle={{ borderRadius: 12, border: '1px solid #E9E9EC', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 grid place-items-center pointer-events-none text-center">
              <div><div className="text-[12px] text-ink-soft">Total</div><div className="text-[28px] font-semibold tabular-nums tracking-[-0.03em]">{total.toLocaleString('en-IN')}</div></div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-3">
            {split.map((s) => (
              <span key={s.status} className="chip border border-line bg-white text-ink-soft !py-1">
                <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[s.status] }} />
                {STATUS_LABEL[s.status]}: <b className="text-ink">{Math.round((s.count / total) * 100)}%</b>
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const [days, setDays] = useState(30)
  const q = useQuery({ queryKey: ['stats', days], queryFn: () => statsApi.get(days), refetchInterval: 60_000 })
  const exp = useExportBatch()
  const { can } = useAuth()
  const d = q.data
  const sub = d?.series.map((s) => s.submissions).slice(-10) ?? []
  const ver = d?.series.map((s) => s.verified).slice(-10) ?? []

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between mt-2">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{greeting()}, {user?.name.split(' ')[0]}</h1>
          <p className="text-ink-soft mt-0.5">{d ? <>{d.totals.pendingReview.toLocaleString('en-IN')} submissions are waiting for review{d.totals.flagged ? <> · <Link to="/submissions?flagged=1" className="text-brand hover:underline">{d.totals.flagged} risk-flagged</Link></> : null}</> : 'Loading today’s queue…'}</p>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-semibold">Highlights</h2>
        <button className="btn-ghost btn-sm" onClick={() => q.refetch()} disabled={q.isFetching}><RefreshCw className={cn('h-3.5 w-3.5', q.isFetching && 'animate-spin')} />Refresh data</button>
      </div>
      {q.isError ? <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card> : (
        <div className="grid grid-cols-4 gap-4">
          {!d ? Array.from({ length: 4 }).map((_, i) => <Card key={i} className="p-4"><Skeleton className="h-4 w-36" /><Skeleton className="h-8 w-20 mt-4" /></Card>) : <>
            <Tile icon={Clock} label="Pending review" value={d.totals.pendingReview} delta={d.deltas.pendingReview} spark={sub} kind="bar" invert />
            <Tile icon={FileOutput} label="Exported to TRACES" value={d.totals.exported} delta={d.deltas.exported} spark={sub} kind="line" />
            <Tile icon={BadgeCheck} label="Verified" value={d.totals.verified} delta={d.deltas.verified} spark={ver} kind="line" />
            <Tile icon={AlertTriangle} label="Action required" value={d.totals.actionRequired} delta={d.deltas.actionRequired} spark={sub.map((v, i) => Math.max(0, v - ver[i]))} kind="bar" invert />
          </>}
        </div>
      )}

      <div className="grid grid-cols-12 gap-4">
        <TrendCard data={d} days={days} setDays={setDays} />
        <DonutCard data={d} />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Card className="col-span-8 overflow-hidden">
          <CardHeader icon={CalendarClock} title="Today’s batches" subtitle="Four IST windows per day · export once a window closes"
            right={<Link to="/batches" className="btn-ghost btn-sm">View all</Link>} />
          {!d ? <TableSkeleton rows={4} cols={5} /> : (
            <div className="px-4 pb-4">
              <div className="rounded-xl border border-line overflow-hidden">
                <table className="w-full">
                  <thead><tr><th className="th">Batch</th><th className="th">Window (IST)</th><th className="th text-right">Count</th><th className="th">Status</th><th className="th text-right">Export</th></tr></thead>
                  <tbody>
                    {d.todayBatches.map((b) => (
                      <tr key={b.id} className="hover:bg-zinc-50/70 transition-colors">
                        <td className="td"><Link to={`/batches/${encodeURIComponent(b.id)}`} className="font-medium hover:text-brand"><span className="inline-block h-2 w-2 rounded-full bg-brand mr-2" />{b.label}</Link><div className="text-[11.5px] text-ink-muted font-mono ml-4">{b.id}</div></td>
                        <td className="td text-ink-soft tabular-nums">{fmtTime(b.windowStart)} – {fmtTime(b.windowEnd)}</td>
                        <td className="td text-right tabular-nums">{b.counts.total}{b.counts.flagged > 0 && <span className="ml-1.5 chip bg-orange-50 text-orange-700">{b.counts.flagged} flagged</span>}</td>
                        <td className="td"><BatchPill status={b.status} /></td>
                        <td className="td text-right">
                          {can('KYC_REVIEWER') ? (
                            <button className="btn-ghost btn-sm" disabled={b.counts.total === 0 || exp.isPending}
                              onClick={() => exp.mutate({ id: b.id, scope: 'pending' })} title="Export pending rows as TRACES CSV">
                              <Download className="h-3.5 w-3.5" />Export
                            </button>
                          ) : <span className="text-ink-muted text-[12px]">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>
        <Card className="col-span-4 p-5 flex flex-col">
          <div className="flex items-center gap-2 text-[15px] font-semibold"><Gift className="h-[17px] w-[17px] text-ink-soft" />Bonus credited</div>
          <p className="text-[12.5px] text-ink-soft mt-0.5">Users rewarded on successful PAN verification</p>
          {!d ? <Skeleton className="h-12 w-28 mt-6" /> : (
            <>
              <div className="text-[40px] font-semibold tracking-[-0.03em] tabular-nums mt-5 leading-none">{d.totals.bonusCredited.toLocaleString('en-IN')}</div>
              <div className="text-[12.5px] text-ink-soft mt-1">users credited</div>
              <div className="mt-auto pt-5 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-brand-tint/70 px-3 py-2.5"><div className="text-[11px] text-brand-700">Cash</div><div className="font-semibold tabular-nums">₹{(d.totals.bonusCredited * 50).toLocaleString('en-IN')}</div></div>
                <div className="rounded-xl bg-brand-tint/70 px-3 py-2.5"><div className="text-[11px] text-brand-700">CI Points</div><div className="font-semibold tabular-nums">{(d.totals.bonusCredited * 300).toLocaleString('en-IN')}</div></div>
              </div>
              <div className="text-[11.5px] text-ink-muted mt-2">₹50 + 300 CI Points per verified user</div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
