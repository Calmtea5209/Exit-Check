# Exit Check design spec

Direction: **bright fintech app, cobalt** (chosen by the user 2026-12-13). The user rejected dark backgrounds, green accents and "AI-looking" designs. Do not use any of them.

- Visual target: `docs/design/target-token-page.png`
- Reference markup: `docs/design/prototype.html`. It is a throwaway prototype. Copy the look, not the code. In prototype.html, use variant `v1` only.

## Tokens (the only colours allowed)

| Token | Value | Use |
|---|---|---|
| `bg` | `#F4F6FA` | page background |
| `card` | `#FFFFFF` | cards, inputs, buttons on cards |
| `ink` | `#0F1B3D` | primary text, dark buttons |
| `muted` | `#6B7590` | labels, hints, secondary text |
| `line` | `#E8ECF3` | borders, gauge track, dividers |
| `brand` | `#2F5BEA` | the one accent: primary button, selected size, links, logo tile |
| `brandSoft` | `#E8EEFE` | selected-size background, icon tiles |
| `danger` | `#E5484D` | high-risk numbers, red verdict, gauge fill when red |
| `dangerSoft` | `#FDECEC` | red verdict pill background |
| `caution` | `#F5A524` | amber verdict |
| `cautionSoft` | `#FEF4E2` | amber verdict pill background |

- A safe or clear verdict uses `brand` blue, **never green**.
- Never use gradients. The only exception is the fallback token avatar circle, used when CoinGecko has no image.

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
- Card shadow: `0 1px 2px rgba(15,27,61,.04), 0 8px 24px rgba(15,27,61,.06)`. Inner tiles use `bg` with no shadow.
- Spacing: card padding 24px, grid gap 20px, page max-width 1080px.

## Token page layout (desktop)

1. **Nav row**: logo tile plus "Exit Check" on the left, and a pill search bar (input plus brand "Check exit" button) on the right.
2. **Hero row**, two columns, 1.25fr and 1fr:
   - **Verdict card**: avatar, name, mint·dex·price, and a verdict pill. Below them sit a semicircle gauge showing the round-trip-if-settles %, a one-line headline in plain English, and one explanatory sentence.
   - **Size card**: size presets ($500 / $1k / $5k / $10k) as 14px-radius buttons, with the selected one in `brandSoft` and `brand`. Below them: "You'd get back at today's price", the hero number "of $X", the delta in `danger`, and two inner tiles (buy pushes price / selling all costs).
3. **Market check card**: 4 stats (turnover ×, pool depth, buyers/sellers 24h, top-10 %), each with a one-line hint. Then the mainnet simulation row (icon tile, sentence, dark "Open in Jupiter" button).
4. **Footer**: "Data by CoinGecko API" link.

On mobile (<760px), every grid collapses to one column, the stats show 2×2, and the search bar spans the full width.

## Copy rules

- Never write "round trip costs X%". Write "lost if price settles back", or "buy pushes price X% · selling all costs Y%".
- Write each verdict headline as a plain sentence, e.g. "Volume here is not depth."
- Write "not rated" for an unknown honeypot status, never "safe".
