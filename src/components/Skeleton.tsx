// A grey bar that holds the place of text while it loads.
export function Bar({ className }: { className: string }) {
  return <span aria-hidden className={`radius-pill block animate-pulse bg-line ${className}`} />;
}
