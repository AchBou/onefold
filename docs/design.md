# Onefold Design

One look for the website, the desktop app and the phone app.

## The idea: calm storage

Onefold keeps one safe copy of every photo and video and frees space on your devices. The
apps should feel quiet, tidy and trustworthy, like a well-kept drawer. Your photos are the
colour; the interface stays neutral around them.

- **Plain words.** "Saved to your vault", "Already in your vault", "Free up space". No jargon
  (hashes, buckets) unless the person asks for details.
- **Green means safe.** Green is used only for "this is safely in your vault" and "space
  freed". Never for decoration, so people learn to trust it.
- **One main action per screen**, in Fold indigo. Everything else is neutral.
- **Nothing private leaves the device for looks.** No web fonts, no image CDNs: the system font
  and local files only.

## Colour

Every app defines the same CSS variables (desktop `src/lib/styles/theme.css`, phone
`src/lib/styles/app.css`, website `static/styles/theme.css`). Change a colour in all three.
Light and dark follow the system setting; the media viewer is always dark.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--bg` | `#f5f6f8` | `#0f1115` | page background |
| `--surface` | `#ffffff` | `#171a20` | cards, panels, rows |
| `--surface-muted` | `#eef0f3` | `#1d2028` | inputs, quiet areas, hover |
| `--border` | `#e2e5ea` | `#2a2e37` | hairlines |
| `--border-strong` | `#cbd0d8` | `#3a3f4b` | input borders, outlines |
| `--text` | `#14161f` | `#eceef2` | body text |
| `--text-muted` | `#5f6676` | `#9aa1ae` | secondary text |
| `--primary` | `#4353d6` | `#8c98f5` | the main action, links, focus |
| `--primary-hover` | `#3644bf` | `#a3adf8` | hover on the main action |
| `--primary-soft` | `#e8ebfc` | `#23284a` | selected chips and tabs |
| `--on-primary` | `#ffffff` | `#0f1115` | text on `--primary` |
| `--success` / `--success-bg` | `#138a5b` / `#e3f5ec` | `#5bd69c` / `#12301f` | safe in the vault, space freed |
| `--warning` / `--warning-bg` | `#b45309` / `#fef3c7` | `#fbbf6a` / `#3a2a10` | needs attention, repair |
| `--danger` / `--danger-bg` | `#c9342b` / `#fde8e6` | `#f28b82` / `#3a1c1a` | delete, errors |
| `--stage` | `#0b0c0f` | `#0b0c0f` | behind photos in the viewer |

## Type

`--font-ui`: the system font (Segoe UI on Windows, Roboto on Android, San Francisco on Apple).
No downloaded fonts.

- Wordmark: `onefold`, lowercase, weight 650, letter spacing `-0.02em`.
- Headings: weight 650, tight letter spacing. Body: 14px on desktop, 15-16px on phone and web.

## Shape and motion

- Corners: `--radius-sm` 6px (inputs, small buttons), `--radius-md` 10px (cards, rows,
  thumbnails), `--radius-lg` 14px (dialogs, setup cards). Tabs and chips are pills.
- 1px borders instead of shadows. Shadows only on things that float (menus, toasts, dialogs).
- Transitions 120-180ms, ease-out. Nothing bounces.

## Logo

`static/brand/onefold.svg` in each app: a duplicate photo card fading behind the one card that
stays (with a folded corner and a check), on an indigo badge. Desktop and phone icons are made
from it (`npm run tauri icon`, Android `res/mipmap-*`).
