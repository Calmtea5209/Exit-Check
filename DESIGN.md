# Exit Check design spec

Direction: **bright fintech app, Tangerine & Navy**. The user chose this palette on 2026-12-13, replacing cobalt. The user rejected dark backgrounds, green accents and "AI-looking" designs. Do not use any of them.

- Visual target: `docs/design/target-token-page.png`. It shows the layout in the old cobalt colours. Take the colours from this file.
- Reference markup: `docs/design/prototype.html`. It is a throwaway prototype. Copy the look, not the code. In prototype.html, use variant `v1` only.

## Tokens (the only colours allowed)

| Token | Value | Use |
|---|---|---|
| `bg` | `#FBF7F2` | page background, inner tiles |
| `card` | `#FFFFFF` | cards, inputs, buttons on cards, text on `ink` |
| `ink` | `#1A2238` | primary text, dark buttons, logo tile |
| `muted` | `#65697C` | labels, hints, secondary text |
| `line` | `#EFE7DC` | borders, gauge track, dividers |
| `brand` | `#C94A08` | the one accent fill: primary buttons, with white (`card`) text, 4.7:1 |
| `brand-bright` | `#F26B1D` | the logo's gauge arc only, as a graphic and never behind text |
| `brand-soft` | `#FEE9DC` | selected-size background, neutral icon tiles |
| `brand-ink` | `#BF400C` | orange text and outlines: links, selected size, hover text, focus ring |
| `clear` | `#2F4FA8` | clear verdict text, dot and gauge fill |
| `clear-soft` | `#E6ECF8` | clear verdict pill, successful simulation tile |
| `danger` | `#C81E4A` | high-risk numbers, red verdict, gauge fill when red |
| `danger-soft` | `#FBE6EC` | red verdict pill, flagged wallet rows |
| `caution` | `#D9A21B` | amber verdict dot and gauge fill |
| `caution-soft` | `#FBF2D9` | amber verdict pill, notices |

Every text and background pair passes WCAG AA, 4.5:1. `muted` and `brand-ink` are one step darker than the preview values (`#707489`, `#C2410C`), which failed on `danger-soft`, `bg` and `brand-soft`.

- **`brand` is a fill, `brand-ink` is text.** A `brand` fill carries white (`card`) text: 4.7:1. On 2026-12-13 the user rejected ink text on the brighter `#F26B1D` fill as odd-looking, so the fill was darkened to `#C94A08` to keep white text at AA. Orange text, an orange outline around text and the focus ring use `brand-ink`. The soft or selected state is `bg-brand-soft` with `text-brand-ink`. A dark button that turns `brand` on hover keeps white text.
- **A clear verdict uses `clear`, never orange and never green.** Orange reads as a warning. The clear pill, dot, gauge fill and number use `clear` and `clear-soft`.
- **`caution` is never text.** It is 2.3:1 on white. Use it for fills, strokes and dots only. Amber-tone text is `ink` on `caution-soft`.
- Keep one accent hue, orange. `clear`, `danger` and `caution` are state colours, not accents.
- Never use gradients. The only exception is the fallback token avatar circle, used when CoinGecko has no image. Its letter is `ink`.

## Type

- Font: **Plus Jakarta Sans** (400/500/600/700/800), loaded via `next/font/google`.
- Every number uses `font-variant-numeric: tabular-nums` and `letter-spacing: -0.02em`.
- Sizes:

| Element | Size and weight |
|---|---|
| Hero number | 46px / 800 |
| Stat number | 28px / 800 |
| Token name | 26px / 800 |
| Section heading | 22px / 800 |
| Body | 14–15px |
| Label | 13px / 600, `muted` |

## Shape and depth

- Radius scale: **cards 24px, controls 14px, pills and the search bar 999px**. No other radii.
- Card shadow: `0 1px 2px rgba(26,34,56,.04), 0 8px 24px rgba(26,34,56,.06)`. Inner tiles use `bg` with no shadow.
- Spacing: card padding 24px, grid gap 20px, page max-width 1080px.

## Token page layout (desktop)

1. **Nav row**: the exit-gauge logo (`src/components/Logo.tsx`: a 36px `ink` tile with a `muted` half-circle track, a `brand-bright` arc and a white needle; the favicon `src/app/icon.svg` is the same mark) plus "Exit Check" on the left, and a pill search bar (input plus a `brand` "Check exit" button with white text) on the right.
2. **Hero row**, two columns, 1.25fr and 1fr:
   - **Verdict card**: avatar, name, mint·dex·price, and a verdict pill. Below them sit a semicircle gauge showing the round-trip-if-settles %, a one-line headline in plain English, and one explanatory sentence.
   - **Size card**: size presets ($500 / $1k / $5k / $10k) as 14px-radius buttons, with the selected one in `brand-soft` and `brand-ink`. Below them: "You'd get back at today's price", the hero number "of $X", the delta in `danger`, and two inner tiles (buy pushes price / selling all costs).
3. **Market check card**: 4 stats (turnover ×, pool depth, buyers/sellers 24h, top-10 %), each with a one-line hint. Then the mainnet simulation row (icon tile, sentence, dark "Open in Jupiter" button).
4. **Footer**: "Data by CoinGecko API" link.

On mobile (<760px), every grid collapses to one column, the stats show 2×2, and the search bar spans the full width.

## Copy rules

- Never write "round trip costs X%". Write "lost if price settles back", or "buy pushes price X% · selling all costs Y%".
- Write each verdict headline as a plain sentence, e.g. "Volume here is not depth."
- Write "not rated" for an unknown honeypot status, never "safe".
