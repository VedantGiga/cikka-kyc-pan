import { useEffect, useMemo, useRef } from 'react'

export function appEnv(): string {
  const v = (import.meta.env.VITE_APP_ENV || '').toUpperCase()
  if (v) return v
  return import.meta.env.MODE === 'production' ? 'PRODUCTION' : import.meta.env.MODE === 'staging' ? 'STAGING' : 'LOCAL'
}

function Barcode({ seed }: { seed: string }) {
  const bars = useMemo(() => {
    let h = 0
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return Array.from({ length: 46 }, () => {
      h = (h * 1103515245 + 12345) >>> 0
      return 1 + (h % 3)
    })
  }, [seed])
  const rects: { x: number; w: number }[] = []
  let x = 0
  bars.forEach((w, i) => {
    if (i % 2 === 0) rects.push({ x, w })
    x += w + (i % 2 ? 1 : 0)
  })
  return (
    <svg viewBox={`0 0 ${x} 34`} preserveAspectRatio="none" className="h-9 w-[150px]" aria-hidden>
      {rects.map((r, i) => <rect key={i} x={r.x} y={0} width={r.w} height={34} fill="#18181B" />)}
    </svg>
  )
}

const notch = 'radial-gradient(circle at 0 50%, transparent 9px, #000 9.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, transparent 9px, #000 9.5px) right / 51% 100% no-repeat'

/** Lanyard length (px) from the anchor to the clip ring. */
const STRAP = 110
const MAX_DRAG = 260

/**
 * Hanging access pass.
 * - Tilts in 3D toward the cursor with a moving light glare.
 * - Can be grabbed and flung: the lanyard stretches, then a damped spring pulls it home
 *   while it swings like a pendulum. Idle, it sways gently.
 * All motion runs in one rAF loop writing transforms directly (no React re-renders).
 */
export function Ticket() {
  const env = appEnv()
  const today = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()).toUpperCase()
  const serial = `CK${new Date().getFullYear()} ${env.slice(0, 3)} 0611`
  const perf = 'border-t-[1.5px] border-dashed border-zinc-300'

  const rootRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const glareRef = useRef<HTMLDivElement>(null)
  const strapL = useRef<SVGPathElement>(null)
  const strapR = useRef<SVGPathElement>(null)
  const ringRef = useRef<SVGGElement>(null)

  useEffect(() => {
    const root = rootRef.current, card = cardRef.current
    if (!root || !card) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // physics state
    const p = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, vrot: 0 }
    const tilt = { x: 0, y: 0, tx: 0, ty: 0, gx: 50, gy: 30, go: 0, tgo: 0 }
    let drag: { id: number; ox: number; oy: number; lastX: number; lastY: number; lastT: number } | null = null
    let hovering = false
    let raf = 0
    let last = performance.now()
    const t0 = last

    const render = () => {
      const { x, y, rot } = p
      card.style.transform =
        `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`
      if (glareRef.current) {
        glareRef.current.style.opacity = String(tilt.go)
        glareRef.current.style.background = `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,.55), rgba(255,255,255,0) 55%)`
      }
      // Lanyard: anchor stays fixed at (±14, 0); ends follow the clip ring on the card.
      const ex = x, ey = STRAP + y
      strapL.current?.setAttribute('d', `M-14 0 Q ${(-14 + ex) / 2 - 2} ${ey * 0.55} ${ex - 3} ${ey - 4}`)
      strapR.current?.setAttribute('d', `M14 0 Q ${(14 + ex) / 2 + 2} ${ey * 0.55} ${ex + 3} ${ey - 4}`)
      ringRef.current?.setAttribute('transform', `translate(${ex} ${ey})`)
    }

    const step = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      if (!drag) {
        // Damped spring back to rest + pendulum rotation driven by horizontal motion.
        const k = 120, c = 11
        p.vx += (-k * p.x - c * p.vx) * dt
        p.vy += (-k * p.y - c * p.vy) * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const idle = hovering || reduce ? 0 : Math.sin((now - t0) / 1000 * 1.05) * 1.2
        const target = idle - p.vx * 0.012
        p.vrot += ((target - p.rot) * 60 - p.vrot * 8) * dt
        p.rot += p.vrot * dt
      }
      // Smooth tilt & glare
      const e = 1 - Math.pow(0.0008, dt)
      tilt.x += (tilt.tx - tilt.x) * e
      tilt.y += (tilt.ty - tilt.y) * e
      tilt.go += (tilt.tgo - tilt.go) * e
      render()
      raf = requestAnimationFrame(step)
    }

    const onMove = (ev: PointerEvent) => {
      const r = card.getBoundingClientRect()
      const nx = (ev.clientX - r.left) / r.width, ny = (ev.clientY - r.top) / r.height
      if (drag && ev.pointerId === drag.id) {
        const nxp = ev.clientX - drag.ox, nyp = ev.clientY - drag.oy
        const len = Math.hypot(nxp, nyp)
        const s = len > MAX_DRAG ? MAX_DRAG / len : 1 // soft leash
        const now = performance.now(), dt = Math.max(1, now - drag.lastT) / 1000
        p.vx = (ev.clientX - drag.lastX) / dt
        p.vy = (ev.clientY - drag.lastY) / dt
        drag.lastX = ev.clientX; drag.lastY = ev.clientY; drag.lastT = now
        p.x = nxp * s; p.y = nyp * s
        // Card hangs from the strap: lean along the strap direction.
        p.rot = (Math.atan2(p.x, STRAP + Math.max(-STRAP + 20, p.y)) * 180) / Math.PI * 0.6
        p.vrot = 0
      }
      const inside = nx >= -0.05 && nx <= 1.05 && ny >= -0.05 && ny <= 1.05
      hovering = inside || !!drag
      if (hovering) {
        tilt.ty = (nx - 0.5) * 18
        tilt.tx = -(ny - 0.5) * 14
        tilt.gx = Math.max(0, Math.min(100, nx * 100))
        tilt.gy = Math.max(0, Math.min(100, ny * 100))
        tilt.tgo = drag ? 0.5 : 0.35
      } else {
        tilt.tx = tilt.ty = 0
        tilt.tgo = 0
      }
    }
    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return
      ev.preventDefault()
      card.setPointerCapture(ev.pointerId)
      drag = { id: ev.pointerId, ox: ev.clientX - p.x, oy: ev.clientY - p.y, lastX: ev.clientX, lastY: ev.clientY, lastT: performance.now() }
      card.style.cursor = 'grabbing'
    }
    const onUp = (ev: PointerEvent) => {
      if (!drag || ev.pointerId !== drag.id) return
      drag = null
      card.style.cursor = 'grab'
      // Cap fling speed so it doesn't fly off.
      const sp = Math.hypot(p.vx, p.vy), max = 2200
      if (sp > max) { p.vx *= max / sp; p.vy *= max / sp }
      p.vrot = -p.vx * 0.05
    }
    const onLeave = () => { if (!drag) { hovering = false; tilt.tx = tilt.ty = 0; tilt.tgo = 0 } }

    window.addEventListener('pointermove', onMove, { passive: true })
    card.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    document.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      card.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div ref={rootRef} className="relative flex flex-col items-center select-none" style={{ paddingTop: STRAP - 22 }} aria-hidden>
      {/* Lanyard (drawn over the card top, under nothing else) */}
      <svg className="absolute left-1/2 top-0 z-20 pointer-events-none" width="1" height="1" style={{ overflow: 'visible' }}>
        <path ref={strapL} d={`M-14 0 L-3 ${STRAP - 4}`} stroke="#27272A" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path ref={strapR} d={`M14 0 L3 ${STRAP - 4}`} stroke="#27272A" strokeWidth="3" strokeLinecap="round" fill="none" />
        <g ref={ringRef} transform={`translate(0 ${STRAP})`}>
          <circle r="7" fill="#3F3F46" stroke="#18181B" strokeWidth="3" />
          <circle r="2.5" fill="#F5F3EE" />
        </g>
      </svg>

      <div ref={cardRef} className="relative z-10 origin-top touch-none cursor-grab will-change-transform" style={{ transformStyle: 'preserve-3d' }}>
        <div className="relative w-[270px] bg-[#F5F3EE] rounded-[6px] drop-shadow-[0_24px_30px_rgba(24,24,27,.22)]"
          style={{ WebkitMask: notch, mask: notch }}>
          <div className="px-5 pt-8 pb-4 flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5"><img src="/logo.png" alt="" draggable={false} className="h-7 w-7 object-contain pointer-events-none" /><div className="text-[26px] font-bold tracking-[-0.04em] leading-none">Cikka</div></div>
              <div className="mt-2 inline-block rounded-full border border-ink px-2.5 py-0.5 text-[11px]">KYC Operations</div>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <div className="h-5 w-5 rounded-tl-full bg-brand" /><div className="h-5 w-5 rounded-full bg-brand-200" />
              <div className="h-5 w-5 bg-ink" /><div className="h-5 w-5 rounded-br-full bg-brand-500" />
            </div>
          </div>
          <div className={`${perf} mx-3`} />
          <div className="px-5 py-3 flex font-mono text-[9.5px] uppercase tracking-[0.06em] leading-[1.6] text-ink-soft">
            <div className="flex-1">PAN review<br />TRACES export<br />Reconciliation<br />Audit</div>
            <div className="pl-3 border-l border-zinc-300">{today}<br />ENV: <span className="text-ink font-semibold">{env}</span><br />TZ: IST<br />ACCESS: <span className="text-ink font-semibold">RESTRICTED</span></div>
          </div>
          <div className="mx-3 h-[170px] rounded-[3px] bg-[#1A1033] relative overflow-hidden">
            <div className="absolute left-4 top-4 text-white text-[22px] font-semibold leading-[1.05] tracking-[-0.03em]">Verify.<br />Export.<br />Reconcile.</div>
            <div className="absolute right-[-18px] top-[-18px] h-24 w-24 rounded-full bg-brand" />
            <div className="absolute right-6 bottom-0 h-[92px] w-14 rounded-t-full bg-brand-500" />
            <div className="absolute right-[86px] bottom-0 h-16 w-16 bg-brand-200 rounded-tr-[40px]" />
            <div className="absolute left-4 bottom-3 text-white/70 text-[9px] font-mono uppercase tracking-[0.1em]">Cikka · KYC · {new Date().getFullYear()}</div>
          </div>
          <div className={`${perf} mx-3 mt-3`} />
          <div className="px-5 py-2.5 grid grid-cols-3 font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-soft">
            <div>Pass type<div className="text-ink font-semibold text-[9.5px] mt-0.5">Staff</div></div>
            <div className="pl-2 border-l border-zinc-300">Auth<div className="text-ink font-semibold text-[9.5px] mt-0.5">Pwd + TOTP</div></div>
            <div className="pl-2 border-l border-zinc-300">Access<div className="text-ink font-semibold text-[9.5px] mt-0.5">Restricted</div></div>
          </div>
          <div className={`${perf} mx-3`} />
          <div className="px-5 pt-3 pb-5 flex items-end justify-between">
            <div><Barcode seed={serial} /><div className="font-mono text-[10px] tracking-[0.12em] mt-1">{serial}</div></div>
            <div className="font-mono text-[8.5px] uppercase text-ink-soft leading-snug text-right">Drag<br />me<br />around<div className="text-[16px] text-ink mt-0.5">↘</div></div>
          </div>
          {/* moving light glare */}
          <div ref={glareRef} className="pointer-events-none absolute inset-0 mix-blend-soft-light" style={{ opacity: 0 }} />
        </div>
      </div>
    </div>
  )
}
