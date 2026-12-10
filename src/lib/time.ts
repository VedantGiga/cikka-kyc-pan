const IST_OFFSET_MIN = 330
export const SLOTS = [
  { slot: 1 as const, label: 'Morning', window: '06:00–11:59', startHour: 6 },
  { slot: 2 as const, label: 'Afternoon', window: '12:00–17:59', startHour: 12 },
  { slot: 3 as const, label: 'Evening', window: '18:00–23:59', startHour: 18 },
  { slot: 4 as const, label: 'Night', window: '00:00–05:59', startHour: 0 },
]

/** Today's date (YYYY-MM-DD) in IST. */
export function istToday(d = new Date()): string {
  return new Date(d.getTime() + IST_OFFSET_MIN * 60000).toISOString().slice(0, 10)
}
export function istHour(d = new Date()): number {
  return new Date(d.getTime() + IST_OFFSET_MIN * 60000).getUTCHours()
}
export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** IST wall-clock → ISO UTC */
export function istToIso(date: string, hour: number, minute = 0, second = 0): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCHours(hour, minute, second)
  return new Date(d.getTime() - IST_OFFSET_MIN * 60000).toISOString()
}
export function currentSlot(d = new Date()): 1 | 2 | 3 | 4 {
  const h = istHour(d)
  if (h < 6) return 4
  if (h < 12) return 1
  if (h < 18) return 2
  return 3
}

const dtf = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
const df = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
const tf = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : `${dtf.format(d)} IST`
}
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso)
  return Number.isNaN(d.getTime()) ? '—' : df.format(d)
}
export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : tf.format(d)
}
export function relTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
export function greeting(d = new Date()): string {
  const h = istHour(d)
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}
