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
      className={`radius-pill flex w-full items-center gap-2 bg-card shadow-bar focus-within:outline-2 focus-within:outline-brand ${
        hero ? "p-2 pl-6" : "p-1.5 pl-[18px] desk:w-[520px]"
      }`}
    >
      <label htmlFor={`q-${size}`} className="sr-only">
        Token name, symbol or address
      </label>
      <input
        id={`q-${size}`}
        name="q"
        type="text"
        required
        placeholder="Search a token or paste its address"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        className={`min-w-0 flex-1 bg-transparent font-medium text-ink outline-none placeholder:text-muted focus-visible:outline-none ${
          hero ? "text-base" : "text-sm"
        }`}
      />
      <button
        type="submit"
        className={`radius-pill shrink-0 bg-brand font-bold text-card hover:bg-ink ${
          hero ? "px-6 py-3 text-[15px]" : "px-[18px] py-2.5 text-sm"
        }`}
      >
        Check exit
      </button>
    </form>
  );
}
