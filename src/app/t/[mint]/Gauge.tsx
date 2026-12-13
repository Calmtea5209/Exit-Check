import { TONE_CLASS, type Tone } from "./explain";

const ARC = "M15 100 A85 85 0 0 1 185 100";

// `fill` is 0..1 of the arc, or null while there is nothing to show.
export function Gauge({
  fill,
  tone,
  value,
  label,
}: {
  fill: number | null;
  tone: Tone;
  value: React.ReactNode;
  label: string;
}) {
  return (
    <div className="relative mx-auto h-[116px] w-[200px] shrink-0">
      <svg width="200" height="110" viewBox="0 0 200 110" aria-hidden>
        <path d={ARC} fill="none" className="stroke-line" strokeWidth="16" strokeLinecap="round" />
        {fill !== null && fill > 0 && (
          <path
            d={ARC}
            fill="none"
            className={TONE_CLASS[tone].stroke}
            strokeWidth="16"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${Math.min(1, fill) * 100} 100`}
          />
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-1 text-center">
        <div className={`num text-[36px] leading-[1.15] font-extrabold ${TONE_CLASS[tone].text}`}>
          {value}
        </div>
        <div className="text-xs font-semibold text-muted">{label}</div>
      </div>
    </div>
  );
}
