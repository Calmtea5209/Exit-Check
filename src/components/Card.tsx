export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`radius-card bg-card p-6 shadow-card ${className}`}>
      {children}
    </section>
  );
}
