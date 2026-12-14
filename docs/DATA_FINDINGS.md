# DATA_FINDINGS — Phase 0 (real exports inspected)

Aggregate findings only. No personal values, names or row-level data are written here.
Produced by `scripts/inspect_data.py` and `scripts/analyze_links.py` (read-only, local).

Files inspected: **Form 23 export** and **Form 67 export** (the two `.xlsx` files the user uploaded; they stay out of git, see `.gitignore`).

---

## 1. Files, sheets, detection

| Export | Sheet name | Signature key found in row 1 | Rows (incl. header) | Columns |
|---|---|---|---|---|
| Form 23 | `bargekharidmostaghimmm` | `bargdarkhastavaliyeh` | 4002 | 71 |
| Form 23 | `datagrid1` | `koamaliati` | 9418 | 7 |
| Form 23 | `datagrid2` | `shoreserial1` | 4001 | 5 |
| Form 23 | `datagrid3` | `modatzamankharid` | 3341 | 13 |
| Form 67 | `formhavaleh67m` | `SHOMARESERIYAl` | 3327 | 38 |
| Form 67 | `datagrid1` | `ITEMDESCRIPTION` | 5882 | 11 |

- Sheet names are **not** stable and both workbooks contain a sheet called `datagrid1`. Detection by signature (row 1) is required and works.
- **Row 2 has the Persian labels in both real files** → data starts at row 3. The "row 2 missing" tolerance is kept anyway.
- Column sets match SPEC section 4 exactly (71 / 7 / 5 / 13 and 38 / 11). No missing key, no unknown key.

## 2. Order forms (Form 23 header)

- 3999 rows with `FormNumber`, 3996 distinct.
- `FormStatus` values: `پیش نویس` 366, `ثبت` 139, `در جریان` 2562, `تایید نهایی` 888, **`ابطال` 42**, **`لغو` 2**. The two cancelled statuses are new; both must count as cancelled.
- Forms per Jalali year: 1401: 710, 1402: 770, 1403: 628, 1404: 929, 1405: 962 → the app must sort by (year, serial), and the dashboard needs a year filter.
- `shomarehparvandeh` (order file number): 904 empty, 3095 stored as **numbers**, all 8 digits, all prefix `2301`.
- Forms without an order number by status: draft 366, submitted 139, in progress 358, final 1, cancelled 40 → "در انتظار پرونده" is a real and large bucket.
- `manbakharid`: `AD` 3095, `PAD` 3, empty otherwise. A second source code exists, so the source must come from the data, not a constant.
- `markaz1` numeric (3234), `markaz2` always empty.

## 3. Order item lines (Form 23, `datagrid1`)

- 9415 data rows; 9060 have description and/or quantity; **354 forms have no item line at all**.
- `meghdar`: 9052 numeric cells, 363 empty. `koamaliati` is the line number (1..n).
- `shomaretabaghehbandi` non-empty on only **170** lines → the MESC of an order line almost always comes from Form 67 or the reference list.
- Distinct units: `عدد` 6843, `بسته` 422, `متر` 387, `دست` 347, `شاخه` 295, `کیلوگرم` 195, `لیتر` 124, `ورق` 98, `متر مربع` 82, `جفت` 48, `رول` 40, then a long tail (`گالن` 6, `تن` 8, `میلی لیتر` 9, `قطعه` 1 …). 423 empty. Aliases are needed (`قطعه`/`عدد`), no default conversions.
- `currencyField1` has only **311 distinct values across 9060 lines** → **ASSUMPTION confirmed: it is not a per-line value. Display only, never sum.**

## 4. Serial sheet (Form 23 `datagrid2`) and purchase sheet (`datagrid3`)

- `shoreserial1` filled on 3095 rows = exactly the forms with an order number. Format: 12 digits = 7-digit center + last 5 digits of the order number.
- **ASSUMPTION `shomaremarkaz == markaz1`: 3045 agree, 49 differ** → confirmed with a warning (`CENTER_MISMATCH`).
- Purchase sheet: `ravalkharid` empty 2541 / `بلی` 449 / `خیر` 348; `shomareresid_90` filled on 797 rows. Placeholder rows exist (`1`, `1398/04/01`, `1111111111`) → placeholder list is needed.

## 5. Delivery form (Form 67 header)

- 3324 rows with `FormNumber`, 3322 distinct.
- `FormStatus`: `تایید نهایی` 2404, `در جریان` 436, `پیش نویس` 295, **`ثبت` 60**, **`ابطال` 129**. So "only final counts as delivered" excludes 129 cancelled and 60 submitted forms.
- `shomarehsefaresh` (order number at header level): **914 empty**, 2402 are 8 digits. Header-level join alone is not enough.
- `shomarehdarkhast` is stored as a **number** in every filled row (2409) → leading zeros are lost: 1600 rows keep 12 digits, **769 rows have 11 digits** and 16 have 13 → `PRECISION_LOST`, rebuild by padding the center to 7 digits.
- `shomareh44m` effectively unused (2 rows).
- `tedad` distribution 1..12 with mode 1 → **it is the number of item lines of the 67**, not a quantity. Confirmed.
- `namevahed` has heavy spelling variants (`تعمیرات`/`تعمیرات مکانیک`, `ابزار دقیق`/`ابزاردقیق`, `واحد 300`/`300`, `اداره برق`/`برق`) → a department alias table is needed for the consumption report.
- `CreateDate` is an **Excel date serial number** in both files (not the text shown in the sample CSV). `CreateDatePersian` and `PersianAcceptanceDate` are Jalali text. `AcceptanceDate` (67) is text — do not parse it.
- Placeholder `1398/02/14 00:00` appears on 631 of 3324 settings of `tarikh` → never a delivery date.
- `shomarepersoneli` is text and filled on 2417 rows: personal data. Must be excluded from every export by default.

## 6. Delivery item lines (Form 67, `datagrid1`)

- 5879 data rows.
- Quantity groups: **both filled 4311** (H/I 4117 equal to B/C, 168 differ), **B/C only 1287**, **H/I only 6**, none 275. → quantity = H, else B (rule confirmed); `QTY_GROUP_CONFLICT` occurs on 168 rows (~3%).
- Where both groups are filled, units are equal on 3607 rows and differ on 678 (mostly one side empty).
- MESC: column D filled 3672, column J filled 4302, both filled with **different values on 609 rows** → prefer D, then J, and flag `MESC_CONFLICT`.
- MESC digit lengths: 14 → 3012 (of which **2736 follow the pseudo rule** center7+tail5+line2), 13 → 1187, 12 → 327, 11 → 305, 15 → 37, 8 → 20, 9 → 25, 10 → 19, other small; 934 rows have no MESC.
  → **ASSUMPTION confirmed: two kinds of code exist.** 14-digit codes that encode the line are pseudo; the 11–13 digit codes are the real catalog family (aggregate by these). Both must be treated separately, as specified.

## 7. Linking (the most important finding)

Line references in Form 67 lines:

| Reference form in `shomaredarkhast` | Lines | Resolution |
|---|---|---|
| 8-digit order number (`23xxxxxx`, sometimes `AD-` prefixed) | 5348 | order known if present in the 23 export |
| 12-digit request serial (center7 + tail5) | ~35 resolved of the 1600 header-level serials | match by tail 5 → unique (3080 tails, **0 ambiguous**) |
| empty (stock issue) | 374 | unlinked delivery |
| 11/13-digit serials | 119 | pad and retry, else `PRECISION_LOST` |

Result of the linking rules on the real files:

- **1879 lines link exactly** to a Form 23 line (order number + line number/ITNO).
- **68 lines** link to a known order but not to a line (fall back to MESC, then description).
- **3436 lines (1489 distinct order numbers)** point to order numbers **that are not in the 23 export**. Almost all have the older prefix `2300`; the export only contains `2301…`. These are real deliveries of older orders, not data errors: the app must show them as a separate bucket («سفارش در فایل ۲۳ نیست»), not hide them and not count them as ordered.
- Orders with a 67 by header reference: 2130; distribution 1 → 1914, 2 → 185, 3 → 21, 4 → 7, 6 → 2, 12 → 1 → many-to-many confirmed.
- Orphans between header sheets and child sheets: **0** in both files (good).

## 8. Corrections (`اصلاحیه`)

`bargdarkhastavaliyeh_22 = TRUE`: **0 rows**. `eslah` non-empty: **30 rows**, and the form flag is not set for them. → The correction rule cannot be confirmed from this data. Implementation: apply supersession only when both the flag is TRUE and `eslah` resolves to a known `FormNumber`; otherwise keep both and raise `CORRECTION_UNRESOLVED`. No `eslah` value will be guessed.

## 9. «شماره نامه» (report column 1)

`626263` was searched in every cell of both workbooks: found **2** times, both in Form 23 free-text columns (`jahatestefadeh`, `tozihat2`). No column holds a letter number systematically.
→ Keep the column, leave it empty, make it user-editable, and fill it from imported legacy rows. Free-text extraction is not reliable.

## 10. Status of every ASSUMPTION in SPEC

| # | Assumption | Verdict | Note |
|---|---|---|---|
| A1 | `jahatestefadeh_27` feeds «واحد» | **CONFIRMED** | values `700B`, `200`, `واحد 300`, `اداره آتش نشانی`, `کارگاه جوششکاری` (free text too) |
| A2 | `currencyField1` unreliable | **CONFIRMED** | 311 distinct for 9060 lines |
| A3 | `shomaremarkaz == markaz1` | **CONFIRMED (95 %)** | 49 differences → warning |
| A4 | Quantity = H, unit = I | **CONFIRMED** | 4317 rows use H/I, 168 conflicts |
| A5 | 14-digit codes are pseudo-MESC | **CONFIRMED** | 2736 of 3012 |
| A6 | `tedad` (67) = line count | **CORRECTED** | it is the number of item lines |
| A7 | Order link from the 67 side (`shomaredarkhast`) | **CONFIRMED** | header join empty on 914 forms, line join works |
| A8 | Correction chain resolvable | **UNKNOWN** | flag never used in this data |
| A9 | «شماره نامه» source column | **REJECTED** | no such column |
| A10 | «تاریخ شمسی/میلادی» = final approval date | **OPEN** | 886 orders have an approval date; user must confirm (see question) |

## 11. Consequences for the build

1. Detect sheets by signature; never by name or order.
2. Read all ID cells as text; rebuild order numbers (8 digits) and serials (7+5) from digits.
3. Link by line reference first, then header reference, then pseudo-MESC/tail, then description; keep every unlinked delivery in its own bucket.
4. Treat `ابطال` and `لغو` as cancelled for both forms; `ثبت` on Form 67 is **not** a delivery.
5. Aggregate by real MESC only; show pseudo-MESC per order line with a badge.
6. Year filter is mandatory (5 Jalali years in the export).
7. Numbers: 3996 orders, 9060 order lines, 3322 deliveries, 5879 delivery lines → well inside the "no freeze" target; a worker keeps the UI smooth.
