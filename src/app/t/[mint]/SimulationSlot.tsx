// Holds the place of the mainnet sell simulation until it is built.
export function SimulationSlot() {
  return (
    <div className="flex items-center gap-[18px]">
      <span
        aria-hidden
        className="radius-control grid size-[46px] shrink-0 place-items-center bg-brand-soft font-extrabold text-brand"
      >
        ◎
      </span>
      <p className="text-[15px] leading-normal text-muted">
        <b className="font-bold text-ink">Mainnet simulation</b> — coming next
      </p>
    </div>
  );
}
