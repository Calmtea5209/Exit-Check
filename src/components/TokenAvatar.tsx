import Image from "next/image";

// CoinGecko's image when it has one, else the symbol's first letter on the
// one gradient DESIGN.md allows.
export function TokenAvatar({
  image,
  symbol,
  size,
}: {
  image?: string | null;
  symbol: string;
  size: number;
}) {
  if (image) {
    return (
      <Image
        src={image}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="radius-pill shrink-0 bg-line object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="radius-pill grid shrink-0 place-items-center bg-[linear-gradient(135deg,#ffb86b,#ff6b9a)] font-extrabold text-card"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
    >
      {symbol.charAt(0).toUpperCase() || "?"}
    </span>
  );
}
