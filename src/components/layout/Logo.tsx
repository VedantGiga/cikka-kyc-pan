export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return <img src="/logo.png" alt="Cikka" className={`${className} object-contain select-none`} draggable={false} />
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-9 w-9 rounded-[10px] bg-white border border-line grid place-items-center shadow-[0_2px_8px_rgba(124,58,237,.18)]">
        <LogoMark className="h-6 w-6" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="font-semibold text-[15px] tracking-[-0.02em]">Cikka</div>
          <div className="text-[10.5px] text-ink-soft uppercase tracking-[0.08em]">Seller Outreach</div>
        </div>
      )}
    </div>
  )
}
