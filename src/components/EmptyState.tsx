import Link from "next/link";
import { Card } from "./Card";

type Action = { href: string; label: string; reload?: boolean };

// A full reload for retries: a soft navigation could reuse the failed render.
export function EmptyState({
  title,
  body,
  actions,
  tone = "neutral",
}: {
  title: string;
  body: React.ReactNode;
  actions: Action[];
  tone?: "neutral" | "danger";
}) {
  return (
    <Card className="flex flex-col gap-4 py-10 desk:px-10">
      <span
        aria-hidden
        className={`radius-control grid size-[46px] place-items-center text-lg font-extrabold ${
          tone === "danger" ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand-ink"
        }`}
      >
        {tone === "danger" ? "!" : "?"}
      </span>
      <div className="flex max-w-[560px] min-w-0 flex-col gap-2">
        <h1 className="text-[22px] leading-tight font-extrabold">{title}</h1>
        <div className="text-[15px] leading-relaxed text-muted">{body}</div>
      </div>
      <div className="flex flex-wrap gap-2">
        {actions.map((a, i) => {
          const className = `radius-control px-[18px] py-3 text-sm font-bold ${
            i === 0 ? "bg-ink text-card hover:bg-brand hover:text-card" : "border-[1.5px] border-line bg-card hover:border-brand-ink"
          }`;
          return a.reload ? (
            <a key={a.href} href={a.href} className={className}>
              {a.label}
            </a>
          ) : (
            <Link key={a.href} href={a.href} className={className}>
              {a.label}
            </Link>
          );
        })}
      </div>
    </Card>
  );
}
