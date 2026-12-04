# iDerra logo

The product name is written **iDerra** (lowercase i, capital D). Domains,
package names, database identifiers and infrastructure names stay as they are.

![iDerra logo preview](iderra-logo-preview.png)

**Mark.** An "iD" monogram: the stem of the D doubles as the stem of the i,
and the i's dot sits above it in emerald. The same emerald dot is used on the
i of the wordmark.

**Colours.** Indigo `#3E35A8`, emerald `#10B981`, white. Dark backgrounds use
`#0F172A`.

**Type.** Wordmark set in Outfit SemiBold (the app's display face), converted
to outlines so it renders the same without the font installed.

| File (in `public/`) | Use |
| --- | --- |
| `iderra-horizontal.svg` / `.png` | Icon + wordmark, light backgrounds (PNG is 3x, for email) |
| `iderra-horizontal-light.svg` / `.png` | Icon + wordmark, dark backgrounds |
| `iderra-favicon.svg` | Rounded app icon, browser tab |
| `iderra-app-icon.svg` | Square full-bleed icon (iOS/Android round it themselves) |
| `iderra-mark.svg` | Monogram without background |
| `iderra-mono.svg` | One-colour monogram (`currentColor`) |
| `favicon.ico` | 16/32/48 px fallback |
| `apple-touch-icon.png` | 180 px home-screen icon |
| `iderra-icon-192.png`, `iderra-icon-512.png`, `iderra-icon-maskable-512.png` | Web app manifest icons |

`generate-logo.py` rebuilds the SVGs (needs `fonttools` and the Outfit 600
TTF from Google Fonts).
