# vendor

Pinned, vendored files. Nothing is loaded from a CDN at runtime.

| File | Package | Version | License | Source |
|---|---|---|---|---|
| `xlsx.full.min.js` | SheetJS community build (`xlsx`) | 0.18.5 | Apache-2.0 (`xlsx-LICENSE.txt`) | npm `xlsx@0.18.5`, `dist/xlsx.full.min.js` |
| `Vazirmatn-Regular.woff2`, `Vazirmatn-Medium.woff2`, `Vazirmatn-Bold.woff2` | Vazirmatn font | 33.0.3 | SIL OFL 1.1 (`Vazirmatn-OFL.txt`) | npm `vazirmatn@33.0.3`, `fonts/webfonts/` |

Jalali conversion is not a vendored file: `js/jalali.js` is a small transcription of the
jalaali-js algorithm (MIT, Behrang Noruzi Niya) with unit tests in `tests/run.js`.

To update a library: install the new pinned version, copy the same file, and update this table.
