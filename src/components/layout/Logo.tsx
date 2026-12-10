export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-8 w-8 rounded-[9px] bg-brand grid place-items-center shadow-[0_2px_8px_rgba(124,58,237,.35)]">
        <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden><path d="M21 11.5a7 7 0 1 0 0 9" stroke="#fff" strokeWidth="3.4" fill="none" strokeLinecap="round" /></svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="font-semibold text-[15px] tracking-[-0.02em]">Cikka</div>
          <div className="text-[10.5px] text-ink-soft uppercase tracking-[0.08em]">KYC Operations</div>
        </div>
      )}
    </div>
  )
}
