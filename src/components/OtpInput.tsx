import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'

export function OtpInput({ onComplete, disabled, error }: { onComplete: (code: string) => void; disabled?: boolean; error?: boolean }) {
  const [vals, setVals] = useState<string[]>(Array(6).fill(''))
  const refs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => { refs.current[0]?.focus() }, [])
  useEffect(() => { if (error) { setVals(Array(6).fill('')); setTimeout(() => refs.current[0]?.focus(), 10) } }, [error])

  const commit = (next: string[]) => {
    setVals(next)
    if (next.every((v) => v !== '')) onComplete(next.join(''))
  }
  const setAt = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, '')
    if (!digits) return
    const next = [...vals]
    let j = i
    for (const d of digits) { if (j > 5) break; next[j++] = d }
    refs.current[Math.min(j, 5)]?.focus()
    commit(next)
  }
  return (
    <div className="flex gap-2" role="group" aria-label="6-digit authentication code">
      {vals.map((v, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el }} value={v} disabled={disabled}
          inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={6} aria-label={`Digit ${i + 1}`}
          className={cn('h-12 w-11 rounded-xl border bg-white text-center text-[20px] font-semibold tabular-nums transition-all duration-150 focus:outline-none focus:border-brand focus:ring-4 focus:ring-brand/10',
            error ? 'border-red-300' : 'border-line', i === 2 && 'mr-2')}
          onChange={(e) => setAt(i, e.target.value)}
          onPaste={(e) => { e.preventDefault(); setAt(0, e.clipboardData.getData('text')) }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault()
              const next = [...vals]
              if (next[i]) next[i] = ''
              else if (i > 0) { next[i - 1] = ''; refs.current[i - 1]?.focus() }
              setVals(next)
            }
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus()
          }}
          onFocus={(e) => e.target.select()} />
      ))}
    </div>
  )
}
