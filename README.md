# سفارشات و وضعیت اقلام — Form 23 / Form 67

A static web app. Drop the two Excel exports (Form 23 = purchase request, Form 67 = goods delivery)
onto one page. The browser reads them locally and shows a Persian (RTL) report and dashboard.

**Live:** https://ehsannaeemirad-droid.github.io/apc23-67/

**No server, no build step, no network call at runtime.** The uploaded data never leaves the browser.

---

## What it shows

| Page | Content |
|---|---|
| **بارگذاری** | Two upload buttons (one for Form 23, one for Form 67), sheet detection per form, row counts |
| **سفارشات** | The fixed 10-column order report: search, year/month filter, searchable multi-select filters for status and the 4 applicant fields, row detail, `.xlsx` download, Excel share, copy table, print |
| **سلامت داده** | Every data-quality code with counts and examples, linking statistics |

The 10 report columns of `سفارشات`, in order and with their source:

| # | Column | Source |
|---|---|---|
| 1 | `شماره فرم 23` | Form 23 first sheet, `FormNumber` |
| 2 | `شماره نامه` | number after «نامه» in `jahatestefadeh` (R), else in `tozihat2` (S); blank if none |
| 3 | `تاريخ صدور` | Form 23 first sheet, `CreateDatePersian` (Jalali) |
| 4 | `واحد` | Form 23 first sheet, `jahatestefadeh_27` |
| 5 | `پروژه / واحد` | Form 23 first sheet, `jahatestefadeh` (R) |
| 6 | `شرح` | Form 23 second sheet (Datagrid1), columns B (`koamaliati`) and C (`sharhkala`) of every item row of that form, joined with ` , ` |
| 7 | `وضعيت` | Form 23 first sheet, `FormStatus` |
| 8 | `شماره سفارش` | related Form 67 header, `shomarehsefaresh` |
| 9 | `شماره فرم 67` | related Form 67 header, `FormNumber` |
| 10 | `وضعیت فرم 67 مربوطه` | related Form 67 header, `FormStatus` |

A Form 67 form belongs to a Form 23 order when its item lines point to the order
(`shomaredarkhast` → `shomarehparvandeh`), or, when no line links, when its header
`shomarehsefaresh` equals that order number. If several 67 forms belong to one order,
their numbers and statuses are joined with ` , ` in the same order. A value with no
source stays blank (never a dash).

Some Form 23 columns are optional: in the header sheet `jahatestefadeh`, `tozihat2`,
`jahatestefadeh_27`, `foriatkharid`, `reisemoteghazi11`; in the items sheet `sharhkala`, `meghdar`,
`vahedkala`, `shomaretabaghehbandi`. An export without them loads with a warning, and the cells and
filters that read them stay blank (with no description column, `شرح` stays blank; line codes alone
are not shown). If a column has a new spelling (for example `sharhkala_1`), the app reads it as the
known column and shows a warning with both names. All other keys are required: if one is missing,
the app stops with a message that names the sheet and the missing columns.

The 4 filter drop-downs use Form 23 first-sheet fields: `متقاضی/نام` (`Applicant`),
`نام مدیر متقاضی` (`namemodirrr`), `رئیس واحد` (`reisvahed`), `متقاضی/اداره` (`reisemoteghazi11`).

Filters:

- Each person field is read as `Name-Title`: the first dash separates them (a dash inside a title
  such as `900-800` stays in the title), and a name repeated at the end of the title is dropped.
- Names and titles get one clean form: Arabic letters become Persian, `رییس` → `رئیس`,
  `H.S.E` → `HSE`, `فرآیند` → `فرایند`, and spacing / word order variants of the same person or
  title count as one. The most common spelling in the file is shown.
- `متقاضی/اداره` shows the department name only, with no person name. It comes from the title of
  `reisemoteghazi11`; when that field is empty or missing in the export, the title of `namemodirrr`
  is used. Role words at the start of the title are removed (`رئیس اداره برق` → `برق`,
  `سرپرست ریاست تعمیرات مکانیک` → `تعمیرات مکانیک`), and names that differ by role word, spacing or
  a known spelling variant (`عملیات غیر صنعتی و کرافت`, `رئیس مهندس فرایند`) count as one department.
  The department `خدمات فنی` is selected by default when the data has it; **پاک کردن فیلترها** returns
  to this default.
- The other three show `Name - Title`, so one person with two roles over time gives two options.
- The **سال** and **ماه** selects (issue date, `CreateDatePersian`) limit the other drop-downs to the
  people, roles and titles that occur in that time. A selection that does not exist in the new time
  is removed.
- All drop-downs have a text box: type part of a name or title to find it quickly. Click items to
  pick several at once (or use ↑ ↓ and Enter). `همه …` clears that drop-down; `×` on a chip removes
  one choice. After a pick the typed text is cleared and the full list returns.
- **پاک کردن فیلترها** clears the search box, the year and month, and every drop-down.

The dashboard code is still in the project (`js/dashboard.js`, `js/model.js` measures, MESC rollup),
but its tab is hidden for now.

## Themes and actions

- **تم** in the top bar switches between four themes: `روشن` (light), `تیره` (dark), `کاغذی` (paper)
  and `آبی` (blue). The choice is saved in this browser with the other settings.
- **چاپ** prints the whole filtered report (all pages), not only the rows on screen. It uses a white
  page, A4 landscape, a small header with the date and row count, and full text in the long columns.
- **ارسال فایل اکسل** builds the same workbook and sends it with the share sheet of the device
  (`navigator.share`). If the browser has no file share, it saves the file and asks you to attach it
  to an email or a message. Nothing is sent without your action.
- **کپی جدول** copies the rows on the current page, with the column headers, as a table (HTML) and
  as tab-separated text. You can paste it into Excel, Word or a message.
- **دانلود سفارشات.xlsx** still saves the workbook file.

## Use

1. Get the Excel export of Form 23 (4 sheets) and Form 67 (2 sheets).
2. Open the app (GitHub Pages URL, or `index.html` on this computer).
3. Use the button **انتخاب فایل فرم ۲۳** for the Form 23 file and **انتخاب فایل فرم ۶۷** for the Form 67 file.
   File names do not matter; the sheets are found by their header keys. A file put in the wrong card is
   refused with a clear message.
4. When both files are loaded the report appears. **Upload again next week (one file or both) and the
   report is rebuilt from the new files.**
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
- `شماره نامه` is read from the text of `jahatestefadeh` (R) first, then `tozihat2` (S):
  the first 5–8 digit number that follows the word «نامه» (for example «به شماره نامه686433» → `686433`).
  If no such number is in the text, the cell stays blank. A number typed by hand in the row detail
  wins over the file text; it is saved in this browser and kept after a new upload.

## Stored on this device

IndexedDB (`orders-app`) keeps the manual letter numbers, the settings and the last upload summary.
`تنظیمات` has backup (JSON), restore and «پاک‌کردن همه داده‌ها». Nothing is sent anywhere.

## Files

```
index.html            one page, four views
css/app.css
js/
  i18n.fa.js          all Persian strings + the 10 report headers + filter labels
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
`سفارشات` (the 10 columns, one row per order), `ردیف‌های سفارش`, `ردیف‌های تحویل`, `سلامت داده`.
Every sheet opens right-to-left. In `سفارشات` every cell is text; a blank value stays a blank cell. The detail sheets keep their quantity columns as numbers with `#,##0`.
The Jalali date columns stay text: Excel has no Jalali calendar, so a date serial would show the wrong day.
The file holds real data, so `.gitignore` keeps `*.xlsx` out of git.

Check the workbook the way Excel reads it (OOXML parts + openpyxl):

```bash
python scripts/check-xlsx.py "گزارش-سفارشات-1405-09-25.xlsx"    # needs: pip install openpyxl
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
