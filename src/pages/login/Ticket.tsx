import { useEffect, useMemo, useRef } from 'react'

function envLabel() { return import.meta.env.MODE === 'production' ? 'PRODUCTION' : 'LOCAL' }

function Barcode({ seed }: { seed: string }) {
  const { bars, width } = useMemo(() => {
    let n = 0
    for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) >>> 0
    const widths = Array.from({ length: 46 }, () => { n = (n * 1103515245 + 12345) >>> 0; return 1 + (n % 3) })
    const bars: { x: number; w: number }[] = []
    let x = 0
    widths.forEach((w, i) => { if (i % 2 === 0) bars.push({ x, w }); x += w + (i % 2 ? 1 : 0) })
    return { bars, width: x }
  }, [seed])
  return (
    <svg viewBox={`0 0 ${width} 34`} preserveAspectRatio="none" className="h-9 w-[150px]" aria-hidden>
      {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={34} fill="#18181B" />)}
    </svg>
  )
}

const NOTCH = 'radial-gradient(circle at 0 50%, transparent 9px, #000 9.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, transparent 9px, #000 9.5px) right / 51% 100% no-repeat'
const ROPE = 110
const MAX_PULL = 260

/** Draggable hanging pass with spring physics, 3D tilt and a glare that follows the cursor. */
export function Ticket() {
  const env = envLabel()
  const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()).toUpperCase()
  const code = `CK${new Date().getFullYear()} ${env.slice(0, 3)} 0611`
  const dash = 'border-t-[1.5px] border-dashed border-zinc-300'

  const wrap = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const glare = useRef<HTMLDivElement>(null)
  const strapL = useRef<SVGPathElement>(null)
  const strapR = useRef<SVGPathElement>(null)
  const clip = useRef<SVGGElement>(null)

  useEffect(() => {
    const root = wrap.current, el = card.current
    if (!root || !el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const p = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, vrot: 0 }
    const t = { x: 0, y: 0, tx: 0, ty: 0, gx: 50, gy: 30, go: 0, tgo: 0 }
    let drag: { id: number; ox: number; oy: number; lastX: number; lastY: number; lastT: number } | null = null
    let hover = false
    let raf = 0
    let prev = performance.now()
    const start = prev

    const paint = () => {
      el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) rotate(${p.rot}deg) perspective(900px) rotateX(${t.x}deg) rotateY(${t.y}deg)`
      if (glare.current) {
        glare.current.style.opacity = String(t.go)
        glare.current.style.background = `radial-gradient(circle at ${t.gx}% ${t.gy}%, rgba(255,255,255,.55), rgba(255,255,255,0) 55%)`
      }
      const ex = p.x, ey = ROPE + p.y
      strapL.current?.setAttribute('d', `M-14 0 Q ${(-14 + ex) / 2 - 2} ${ey * 0.55} ${ex - 3} ${ey - 4}`)
      strapR.current?.setAttribute('d', `M14 0 Q ${(14 + ex) / 2 + 2} ${ey * 0.55} ${ex + 3} ${ey - 4}`)
      clip.current?.setAttribute('transform', `translate(${ex} ${ey})`)
    }

    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - prev) / 1000)
      prev = now
      if (!drag) {
        p.vx += (-120 * p.x - 11 * p.vx) * dt
        p.vy += (-120 * p.y - 11 * p.vy) * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const sway = (hover || reduced ? 0 : Math.sin(((now - start) / 1000) * 1.05) * 1.2) - p.vx * 0.012
        p.vrot += ((sway - p.rot) * 60 - p.vrot * 8) * dt
        p.rot += p.vrot * dt
      }
      const k = 1 - Math.pow(8e-4, dt)
      t.x += (t.tx - t.x) * k
      t.y += (t.ty - t.y) * k
      t.go += (t.tgo - t.go) * k
      paint()
      raf = requestAnimationFrame(tick)
    }

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const nx = (e.clientX - r.left) / r.width
      const ny = (e.clientY - r.top) / r.height
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.ox, dy = e.clientY - drag.oy
        const len = Math.hypot(dx, dy)
        const s = len > MAX_PULL ? MAX_PULL / len : 1
        const now = performance.now()
        const sec = Math.max(1, now - drag.lastT) / 1000
        p.vx = (e.clientX - drag.lastX) / sec
        p.vy = (e.clientY - drag.lastY) / sec
        drag.lastX = e.clientX; drag.lastY = e.clientY; drag.lastT = now
        p.x = dx * s; p.y = dy * s
        p.rot = (Math.atan2(p.x, ROPE + Math.max(-ROPE + 20, p.y)) * 180 / Math.PI) * 0.6
        p.vrot = 0
      }
      hover = (nx >= -0.05 && nx <= 1.05 && ny >= -0.05 && ny <= 1.05) || !!drag
      if (hover) {
        t.ty = (nx - 0.5) * 18; t.tx = -(ny - 0.5) * 14
        t.gx = Math.max(0, Math.min(100, nx * 100)); t.gy = Math.max(0, Math.min(100, ny * 100))
        t.tgo = drag ? 0.5 : 0.35
      } else { t.tx = t.ty = 0; t.tgo = 0 }
    }
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, ox: e.clientX - p.x, oy: e.clientY - p.y, lastX: e.clientX, lastY: e.clientY, lastT: performance.now() }
      el.style.cursor = 'grabbing'
    }
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      drag = null
      el.style.cursor = 'grab'
      const sp = Math.hypot(p.vx, p.vy), cap = 2200
      if (sp > cap) { p.vx *= cap / sp; p.vy *= cap / sp }
      p.vrot = -p.vx * 0.05
    }
    const onLeave = () => { if (!drag) { hover = false; t.tx = t.ty = 0; t.tgo = 0 } }

    window.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    document.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div ref={wrap} className="relative flex flex-col items-center select-none" style={{ paddingTop: ROPE - 22 }} aria-hidden>
      <svg className="absolute left-1/2 top-0 z-20 pointer-events-none" width="1" height="1" style={{ overflow: 'visible' }}>
        <path ref={strapL} d={`M-14 0 L-3 ${ROPE - 4}`} stroke="#27272A" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path ref={strapR} d={`M14 0 L3 ${ROPE - 4}`} stroke="#27272A" strokeWidth="3" strokeLinecap="round" fill="none" />
        <g ref={clip} transform={`translate(0 ${ROPE})`}>
          <circle r="7" fill="#3F3F46" stroke="#18181B" strokeWidth="3" />
          <circle r="2.5" fill="#F5F3EE" />
        </g>
      </svg>

      <div ref={card} className="relative z-10 origin-top touch-none cursor-grab will-change-transform" style={{ transformStyle: 'preserve-3d' }}>
        <div className="relative w-[270px] bg-[#F5F3EE] rounded-[6px] drop-shadow-[0_24px_30px_rgba(24,24,27,.22)]" style={{ WebkitMask: NOTCH, mask: NOTCH }}>
          <div className="px-5 pt-8 pb-4 flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <img src="/logo.png" alt="" draggable={false} className="h-7 w-7 object-contain pointer-events-none" />
                <div className="text-[26px] font-bold tracking-[-0.04em] leading-none">Cikka</div>
              </div>
              <div className="mt-2 inline-block rounded-full border border-ink px-2.5 py-0.5 text-[11px]">Seller Outreach</div>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <div className="h-5 w-5 rounded-tl-full bg-brand" />
              <div className="h-5 w-5 rounded-full bg-brand-200" />
              <div className="h-5 w-5 bg-ink" />
              <div className="h-5 w-5 rounded-br-full bg-brand-500" />
            </div>
          </div>
          <div className={`${dash} mx-3`} />
          <div className="px-5 py-3 flex font-mono text-[9.5px] uppercase tracking-[0.06em] leading-[1.6] text-ink-soft">
            <div className="flex-1">Discover brands<br />Find founders<br />Send outreach<br />Track replies</div>
            <div className="pl-3 border-l border-zinc-300">
              {date}<br />ENV: <span className="text-ink font-semibold">{env}</span><br />TZ: IST<br />ACCESS: <span className="text-ink font-semibold">INTERNAL</span>
            </div>
          </div>
          <div className="mx-3 h-[170px] rounded-[3px] bg-[#1A1033] relative overflow-hidden">
            <div className="absolute left-4 top-4 text-white text-[22px] font-semibold leading-[1.05] tracking-[-0.03em]">Discover.<br />Reach.<br />Onboard.</div>
            <div className="absolute right-[-18px] top-[-18px] h-24 w-24 rounded-full bg-brand" />
            <div className="absolute right-6 bottom-0 h-[92px] w-14 rounded-t-full bg-brand-500" />
            <div className="absolute right-[86px] bottom-0 h-16 w-16 bg-brand-200 rounded-tr-[40px]" />
            <div className="absolute left-4 bottom-3 text-white/70 text-[9px] font-mono uppercase tracking-[0.1em]">Cikka · Outreach · {new Date().getFullYear()}</div>
          </div>
          <div className={`${dash} mx-3 mt-3`} />
          <div className="px-5 py-2.5 grid grid-cols-3 font-mono text-[8.5px] uppercase tracking-[0.06em] text-ink-soft">
            <div>Pass type<div className="text-ink font-semibold text-[9.5px] mt-0.5">Staff</div></div>
            <div className="pl-2 border-l border-zinc-300">Auth<div className="text-ink font-semibold text-[9.5px] mt-0.5">Email + Pwd</div></div>
            <div className="pl-2 border-l border-zinc-300">Access<div className="text-ink font-semibold text-[9.5px] mt-0.5">Internal</div></div>
          </div>
          <div className={`${dash} mx-3`} />
          <div className="px-5 pt-3 pb-5 flex items-end justify-between">
            <div>
              <Barcode seed={code} />
              <div className="font-mono text-[10px] tracking-[0.12em] mt-1">{code}</div>
            </div>
            <div className="font-mono text-[8.5px] uppercase text-ink-soft leading-snug text-right">Drag<br />me<br />around<div className="text-[16px] text-ink mt-0.5">↘</div></div>
          </div>
          <div ref={glare} className="pointer-events-none absolute inset-0 mix-blend-soft-light" style={{ opacity: 0 }} />
        </div>
      </div>
    </div>
  )
}
