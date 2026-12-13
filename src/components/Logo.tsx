// The exit gauge: the token page's half-circle meter, shrunk to a mark.
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden className="shrink-0">
      <rect width="36" height="36" rx="10" className="fill-ink" />
      <path d="M8 24a10 10 0 0 1 20 0" fill="none" className="stroke-muted" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M8 24a10 10 0 0 1 6-9.2" fill="none" className="stroke-brand-bright" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M18 24 23.5 15.5" className="stroke-card" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="18" cy="24" r="2.4" className="fill-card" />
    </svg>
  );
}
