import { search } from "@/app/actions";

export function SearchBar({
  size = "nav",
  autoFocus = false,
}: {
  size?: "nav" | "hero";
  autoFocus?: boolean;
}) {
  const hero = size === "hero";
  return (
    <form
      action={search}
      role="search"
      // One ring for the whole pill. The input inside draws none of its own.
      className={`radius-pill flex w-full items-center gap-2 bg-card shadow-bar focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-ink ${
        hero ? "p-2 pl-6" : "p-1.5 pl-[18px] desk:w-[520px]"
      }`}
    >
      <label htmlFor={`q-${size}`} className="sr-only">
        Token name, token address or wallet address
      </label>
      <div className="relative flex min-w-0 flex-1 items-center">
        <input
          id={`q-${size}`}
          name="q"
          type="text"
          required
          // The visible placeholder is the span below, so it can be shorter on phones.
          placeholder=" "
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          className={`peer w-full bg-transparent font-medium text-ink outline-none ${hero ? "text-base" : "text-sm"}`}
        />
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-y-0 left-0 flex items-center truncate font-medium text-muted peer-[:not(:placeholder-shown)]:hidden ${
            hero ? "text-base" : "text-sm"
          }`}
        >
          <span className="desk:hidden">Token or wallet address</span>
          <span className="hidden desk:inline">Search a token, or paste any address</span>
        </span>
      </div>
      <button
        type="submit"
        className={`radius-pill shrink-0 bg-brand font-bold text-card hover:bg-ink hover:text-card ${
          hero ? "px-6 py-3 text-[15px]" : "px-[18px] py-2.5 text-sm"
        }`}
      >
        Check exit
      </button>
    </form>
  );
}
