import Link from "next/link";
import { SearchBar } from "./SearchBar";

export function Nav({ search = true }: { search?: boolean }) {
  return (
    <nav className="mb-6 flex flex-wrap items-center gap-3.5 desk:flex-nowrap">
      <Link href="/" className="flex items-center gap-2.5 text-xl font-extrabold">
        <span
          aria-hidden
          className="radius-control grid size-9 place-items-center bg-brand text-lg text-card"
        >
          ↗
        </span>
        Exit Check
      </Link>
      {search && (
        <div className="w-full desk:ml-auto desk:w-auto">
          <SearchBar />
        </div>
      )}
    </nav>
  );
}
