# سفارشات و وضعیت اقلام — Form 23 / Form 67

A static web app. Drop the two Excel exports (Form 23 = purchase request, Form 67 = goods delivery)
onto one page. The browser reads them locally and shows a Persian (RTL) report and dashboard.

**Live:** https://ehsannaeemirad-droid.github.io/apc23-67/

**No server, no build step, no network call at runtime.** The uploaded data never leaves the browser.

---

## What it shows

| Page | Content |
|---|---|
| **بارگذاری** | Drop zone, sheet detection per form, row counts, KPI cards |
| **سفارشات** | The fixed 13-column order report: search, year/status filter, row detail, `.xlsx` export |
| **سلامت داده** | Every data-quality code with counts and examples, linking statistics |

The 13 report columns, in order: `رديف`, `شماره فرم`, `متقاضی/نام`, `شماره نامه`, `پروژه / واحد`,
`واحد`, `متقاضی/اداره`, `تاريخ صدور`, `وضعيت`, `واحد کالا`, `شرح`, `شماره 67M`, `شماره سفارش`.
The Arabic `ي` in `تاريخ`, `وضعيت`, `رديف` is kept. A value with no source stays blank.

The dashboard code is still in the project (`js/dashboard.js`, `js/model.js` measures, MESC rollup),
but its tab is hidden for now. Upload shows the 13-column table only.

## Use

1. Get the Excel export of Form 23 (4 sheets) and Form 67 (2 sheets).
2. Open the app (GitHub Pages URL, or `index.html` on this computer).
3. Drop both files. Order does not matter, and one merged workbook also works.
4. The report appears. **Upload again next week and the report is rebuilt from the new files.**
5. `دانلود سفارشات.xlsx` on the **سفارشات** tab builds the workbook in the browser and saves it.

Opening `index.html` directly from disk works (no modules, no CORS, no fonts from the internet).

## Data rules (verified on the real exports, see `docs/DATA_FINDINGS.md`)

- Sheets are found by their **header keys** in row 1, never by file name, sheet name or position.
- `FormNumber` (`1405/919`) is text. Order numbers are 8 digits `23xxxxxx`, rebuilt from digits.
- Long IDs stored as numbers lose leading zeros (11 digits instead of 12): reported as `PRECISION_LOST` and rebuilt from the last five digits.
- A delivery line links to an order line in this order: order number + line number → MESC inside the same order → description similarity ≥ 0.6 (flagged for review) → order only.
- Form 67 lines that point to an order **not present** in the Form 23 export (mostly old `2300…` numbers) are kept and shown separately. They are not errors and they are not counted as ordered.
- `ابطال` and `لغو` count as cancelled. On Form 67 only `تایید نهایی` counts as delivered; `در جریان` and `ثبت` stay in the "in progress" bucket.
- Quantities come from column H (fallback B) with the unit in column I (fallback C). Different units are never added silently: the line is flagged `UNIT_MISMATCH` and no remaining quantity is computed.
- 14-digit MESC codes that encode `center + order tail + line` are shown as **کد موقت سامانه** and are not aggregated with real catalogue codes.
- `شماره نامه` has no source column in the exports. The column exists, stays empty, and you can type the number in the row detail; it is saved in this browser.

## Stored on this device

IndexedDB (`orders-app`) keeps the manual letter numbers, the settings and the last upload summary.
`تنظیمات` has backup (JSON), restore and «پاک‌کردن همه داده‌ها». Nothing is sent anywhere.

## Files

```
index.html            one page, four views
css/app.css
js/
  i18n.fa.js          all Persian strings + the 17 report headers
  util.js             Persian normalization, numbers, text
  jalali.js           Jalali <-> Gregorian (jalaali-js algorithm, MIT)
  dates.js            date cell parsing (Excel serial, Jalali text, M/D/YYYY text)
  schema.js           sheet signatures, required keys, unit/status defaults
  read.js             workbook reading + sheet identification
  model.js            orders, deliveries, linking, measures, MESC rollup, issues
  store.js            IndexedDB wrapper
  exportxlsx.js       the downloadable workbook
  ui.js               report table, upload panel, row detail, data quality
  dashboard.js        dashboard
  main.js             bootstrap
vendor/               xlsx 0.18.5 (Apache-2.0), Vazirmatn fonts (OFL) — see vendor/README.md
defaults/             default mapping tables (no real data)
scripts/              data inspection (Python), the pre-commit guard and make-xlsx.js
tests/run.js          unit tests + synthetic end-to-end test
docs/                 SPEC.md, DATA_FINDINGS.md
private-data/         your real exports — git-ignored, never committed
```

## Build the Excel file without the browser

The page has the same output behind the button **«دانلود سفارشات.xlsx»** on the **سفارشات** tab. The browser saves it to your download folder. To make the file on this computer:

```bash
node scripts/make-xlsx.js                       # reads private-data/23.xlsx and 67.xlsx
node scripts/make-xlsx.js <23.xlsx> <67.xlsx>   # or two paths you give
```

It writes `گزارش-سفارشات-<1405-09-24>.xlsx` in the project folder, with the same four sheets:
`سفارشات` (the 13 columns, one row per order), `ردیف‌های سفارش`, `ردیف‌های تحویل`, `سلامت داده`.
Every sheet opens right-to-left. In `سفارشات`, `رديف` is a real number and every other cell is text;
a blank value stays a blank cell. The detail sheets keep their quantity columns as numbers with `#,##0`.
The Jalali date columns stay text: Excel has no Jalali calendar, so a date serial would show the wrong day.
The file holds real data, so `.gitignore` keeps `*.xlsx` out of git.

Check the workbook the way Excel reads it (OOXML parts + openpyxl):

```bash
python scripts/check-xlsx.py "گزارش-سفارشات-1405-09-23.xlsx"    # needs: pip install openpyxl
```

## Tests

```bash
node tests/run.js           # unit tests + synthetic workbook (no real data)
node tests/run.js --real    # also runs the pipeline on private-data/*.xlsx (local only)
```

## Deploy (GitHub Pages)

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
All paths are relative, so the app works under `https://<user>.github.io/<repo>/`.

## Real data is never committed

`.gitignore` blocks `private-data/`, `*.xlsx`, `*.xls`, `*.csv`.
`node scripts/precommit-check.js` refuses staged spreadsheets and files above 5 MB.
Enable it as a hook once per clone:

```bash
git config core.hooksPath scripts/hooks
```

## Known limits

- The exported `.xlsx` stores the right-to-left sheet view on all four sheets. The Jalali date columns stay text, because Excel has no Jalali calendar.
- The monthly delivery chart draws at most the last 30 months and says so in its label.

- Because the two exports cover different time windows, most Form 67 lines point at orders that are not in the Form 23 file. The data-quality page reports them as `LINK_ORDER_NOT_IN_23`; remaining quantities are only meaningful for linked orders.
- The correction chain (`اصلاحیه`) is implemented but the current data never sets the flag, so it is untested on real rows.
- Unit conversions are empty by default on purpose: you fill them in `defaults/mappings.default.json` if you want them.
