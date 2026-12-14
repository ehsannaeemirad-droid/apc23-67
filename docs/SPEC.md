# SPEC — Orders & MESC Status Web App (Form 23 / Form 67)

> Hand this file to the coding agent together with the starter prompt in section 0.
> Language: this spec is in English; **the app UI must be Persian (RTL)**. Persian strings that matter are quoted verbatim.

---

## 0. How to use this file

Put this file in the new repository as `docs/SPEC.md`. Give the agent this prompt:

```
You are building a client-side web app from the specification in docs/SPEC.md. Read the whole file first.

Rules:
1. Work in the phases of section 15, one phase at a time. Start with Phase 0 (inspect the real data and write docs/DATA_FINDINGS.md). Do not start Phase 1 until Phase 0 is written and I have read it.
2. The real Excel exports are in ./private-data/ . That folder MUST be in .gitignore before anything else is committed. Never commit, upload, print in full, or send over the network any real data. Tests use only synthetic fixtures that you generate.
3. The app is static (HTML + ES modules + vendored libraries). No server, no build step required, no network calls at runtime, no CDN. It must work when hosted on GitHub Pages and also when opened offline.
4. Every place where the spec says "ASSUMPTION" must be verified against the real files in Phase 0. If reality differs, tell me and propose the fix; do not silently pick one.
5. If something is ambiguous, ask me one concise question instead of guessing.
6. After each phase, run the tests, summarize what works, list open issues, and wait.
```

---

## 1. Goal

A company has two electronic forms and exports each to Excel:

| Form | Meaning |
|---|---|
| **Form 23 (23M)** | Purchase order / purchase request. One form = one request with several item lines. |
| **Form 67 (67M)** | Goods delivery form. Records delivery of goods **from the warehouse to the consuming unit** (confirmed by the user). |
| 44M (not exported) | Warehouse receipt. Only its number appears inside some Form 23 fields. |

Each week a user downloads the latest version of both exports. The app lets the user **drop the two `.xlsx` files onto one page**; the app processes them **entirely in the browser** and shows:

1. **«سفارشات»** — a searchable order table in a fixed 17-column schema (section 9), downloadable as `.xlsx`.
2. **A status dashboard** — per MESC (standard item code), how much was ordered, how much was delivered, how much should still remain, plus search and analysis (section 10).

Expected usage: rare, by anyone who has access to the two exports, usually the same person who downloads them.

---

## 2. Hard constraints

- **Static client-side app.** `index.html` + ES modules + vendored libs. No backend, no database server.
- **Privacy:** uploaded data never leaves the browser. No analytics, no fonts/scripts/CSS from other origins, no `fetch` to external URLs. The repository is **public**, so it must contain no real data, no real names, no real file samples.
- **Vendored dependencies at pinned versions** in `/vendor` (e.g. SheetJS community build for reading/writing `.xlsx`; one small charting library or hand-written SVG). Record name, version, license in `vendor/README.md`. Pick versions that are at least two weeks old.
- **Persian-first UI:** `dir="rtl"`, `lang="fa"`, Jalali (Shamsi) dates shown by default with Gregorian available, Persian digits optional via a toggle, vendored Persian font (e.g. Vazirmatn, OFL license) with `Tahoma, sans-serif` fallback. Must be usable on a phone.
- **Offline-capable** after first load (simple service worker is optional, Phase 5).
- **Performance:** typical export is a few thousand rows; must stay responsive up to ~50,000 rows. Parse and compute in a Web Worker if processing takes more than ~1 second.
- **Auditable logic:** all business rules live in plain, unit-tested modules (no logic buried in UI code).
- **No fake security:** do not add a client-side password check around the data; the data is never published, so none is needed.

---

## 3. Business flow

```
Form 23 (request, approval chain)
   → document control/warehouse assigns "order file number" (شماره پرونده), e.g. 23014409, source code "AD" → order number "AD-23014409"
   → procurement buys
   → goods arrive; warehouse receipt (44M)
   → Form 67 (delivery to the requesting/consuming unit)
```

Form 23 approval chain (stages as columns): applicant → head of requesting unit → manager → deputy → budget/finance → document control + warehouse manager (assigns file number, warehouse no.) → acting department (procurement) with purchase level (article 11 of the transactions regulations) → procurement head assigns buyer → buyer executes purchase (vendor, amount, receipts).

Form 67 chain: requesting unit head → applicant's manager → receiving employee → receiving supervisor → unit manager → head of goods & warehouse operations → final receiver (person, personnel number, unit).

Relationship is **many-to-many**: one order may have several 67s (partial deliveries); a 67 may contain no order reference (a stock issue, not an error).

---

## 4. Input files

Both files are `.xlsx` workbooks with several sheets. **Identify files and sheets by their header keys, not by file name, sheet name or position** (see signatures below). The user may drop both files in any order, even with many files; ignore unrecognized files with a clear message.

### 4.1 Common layout

- **Row 1 = technical keys** (English/phonetic, unique per sheet). **Row 2 = Persian labels** (NOT unique — many "توضیحات", "تاریخ", "نوع خرید" repeated, some empty). **Data starts at row 3.** Always use row 1 as column identifiers. Tolerate a file where row 2 is missing (detect: cell A2 equals `شماره فرم`).
- `FormNumber` (e.g. `1405/919`) = Jalali year + `/` + serial; serial resets every year. It is a **text key**, never a date or number. Sort by (year, serial) numerically, not lexicographically.
- Everything quoted in this document as a sample is synthetic/illustrative.

### 4.2 Form 23 export (4 sheets, all keyed by `FormNumber`)

**Sheet signatures:** S1 contains `bargdarkhastavaliyeh`; S2 contains `koamaliati`; S3 contains `shoreserial1`; S4 contains `modatzamankharid`.

#### Sheet 1 — header, one row per form (71 columns)

| # | Key | Persian label | Meaning / notes |
|---|---|---|---|
| 1 | `FormNumber` | شماره فرم | primary key, e.g. `1405/915` |
| 2 | `Serial` | سریال | numeric serial part |
| 3 | `FormStatus` | وضعیت | seen: `پیش نویس` (draft), `ثبت` (submitted), `در جریان` (in progress), `تایید نهایی` (final). Others may exist (rejected/cancelled) — collect the full list in Phase 0 |
| 4 | `FormStatusReason` | دلیل وضعیت | who currently holds the form (e.g. `رئیس تدارکات`) |
| 5 | `CreateDate` | تاریخ ایجاد | Gregorian text **M/D/YYYY H:mm (24h)** e.g. `12/5/2026 9:08` = 5 Dec 2026 |
| 6 | `CreateDatePersian` | تاریخ شمسی ایجاد | `1405/09/14 09:08:00` |
| 7 | `Creator` | ایجادکننده | name format "First Last" |
| 8 | `Applicant` | درخواست کننده | format "Last First-Title" (hyphen before the job title) |
| 9 | `AcceptanceDate` | تاریخ تایید نهایی | empty until final approval |
| 10 | `PersianAcceptanceDate` | تاریخ شمسی تایید نهایی | |
| 11 | `bargdarkhastavaliyeh` | برگ درخواست اولیه | `TRUE/FALSE` (original request sheet) |
| 12 | `bargdarkhastavaliyeh_22` | برگ درخواست اصلاحیه | `TRUE/FALSE` (**correction** request sheet) |
| 13 | `noetayeh_4` | نوع تهیه | procurement type entered by applicant (e.g. `خرید`) |
| 14 | `noekharidd` | نوع خرید | purchase type entered by applicant (e.g. `خرید داخلی`) |
| 15 | `eslah` | شماره درخواست خرید (23M) اولیه به جهت اصلاح | original form number that this correction amends |
| 16 | `tarikhdarkhast` | تاریخ 23M اولیه | |
| 17 | `reisemoteghazi11` | رئیس واحد متقاضی | format "Name - Title" |
| 18 | `jahatestefadeh` | شرح کالای درخواستی | free text; often empty when items are in Sheet 2 |
| 19 | `tozihat2` | توضیحات در صورت لزوم | |
| 20 | `peyvastmostanadat` | آیا مستندات پیوست دارد | e.g. `عدم پیوست می باشد` |
| 21 | `jahatestefadeh_27` | جهت استفاده واحد | unit/project of use (plant unit like `100`, `700A`, or project text) — **ASSUMPTION** that it feeds target column «واحد» |
| 22 | `foriatkharid` | فوریت خرید | urgency, e.g. `اضطراری -` |
| 23 | `tarikh2niyaz` | تاریخ مورد نیاز خرید | requested need date |
| 24 | `namemoteghazii` | نام متقاضی | format "First Last__Title" (double underscore) |
| 25 | `namemodirrr` | نام مدیر متقاضی | |
| 26 | `reisvahed` | رئیس واحد | |
| 27 | `textareaField1` | توضیحات | |
| 28 | `modirmoteghazi11_7` | معاونت مربوطه | |
| 29 | `namemodirmo` | مدیر متقاضی | |
| 30 | `textareaField1_61` | توضیحات | |
| 31 | `namemoavenmo` | معاون مربوطه | |
| 32 | `radifbodjeh` | پروژه ای | budget type |
| 33 | `radifbodjeh_31` | هزینه ای | budget type |
| 34 | `shomareradifbojeh` | شماره ردیف بودجه | |
| 35 | `mablaghbojeh` | مبلغ بودجه (عدد) | |
| 36 | `horof` | مبلغ بودجه (حروف) | |
| 37 | `tozihat` | توضیحات | |
| 38 | `taidkoondeh1` | رئیس مهندسی عمومی | approver |
| 39 | `shomarehesab` | شماره حساب | account code |
| 40 | `markaz1` | مرکز 1 | cost center |
| 41 | `markaz2` | مرکز 2 | cost center |
| 42 | `tarikh1` | تاریخ | finance step date |
| 43 | `tozihat1mali` | توضیحات | |
| 44 | `masulbodjeh` | مسئول بودجه کنترل هزینه | |
| 45 | `shomarehparvandeh` | شماره پرونده | **order file number**, 8 digits `23xxxxxx`; empty until document-control stage |
| 46 | `manbakharid` | منبع خرید | code, e.g. `AD` |
| 47 | `tarikhniyaz` | تاریخ نیاز | |
| 48 | `noetayeh` | نوع تهیه | entered at warehouse stage |
| 49 | `shomareanbar` | شماره انبار | e.g. `33` |
| 50 | `tarikh` | تاریخ | warehouse step date |
| 51 | `noekharidd1d` | نوع خرید | warehouse stage |
| 52 | `noekharidd1d_98` | نوع درخواست خرید | e.g. `خرید فوری` |
| 53 | `tozihat1` | توضیحات | |
| 54 | `kotrolasnad` | سرپرست کنترل اسناد | |
| 55 | `modiranbar1` | مدیر انبار | |
| 56 | `datetimeField5` | (no label) | step date |
| 57 | `tozihaat` | توضیحات در صورت لزوم | |
| 58 | `noekharidd1d_45` | نوع خرید | procurement stage |
| 59 | `edareeghdamkonandeh` | اداره اقدام کننده | acting department |
| 60 | `datetimeField1` | (no label) | step date |
| 61 | `satehkharid` | سطح خرید (ماده 11) | e.g. `جزیی یک داخلی` |
| 62 | `tozihat3a` | توضیحات | |
| 63 | `tainmamorkharid1` | تعیین رئیس تدارکات | |
| 64 | `datetimeField2` | (no label) | step date |
| 65 | `tozihat3t1` | توضیحات | |
| 66 | `tainmamorkharid1_23` | تعیین کارشناس خرید | |
| 67 | `datetimeField3` | (no label) | step date |
| 68 | `tozihat3111` | توضیحات | |
| 69 | `mamorkharid1` | کارشناس خرید | buyer |
| 70 | `datetimeField4` | (no label) | step date |
| 71 | `tozihat3t` | توضیحات | |

Notes:
- Purchase type exists in three stages (`noekharidd` → `noekharidd1d` → `noekharidd1d_45`) and procurement type in two (`noetayeh_4` → `noetayeh`). **Rule: the latest non-empty stage wins**; if they conflict, flag a data-quality warning.
- The same free-text note is often copied into several `tozihat*` columns as the form travels through stages; dedupe when displaying notes.
- Many columns are empty for forms still in early stages. Drafts are almost entirely empty.

#### Sheet 2 — item lines (many rows per form)

| Key | Persian label | Meaning |
|---|---|---|
| `FormNumber` | شماره فرم | |
| `koamaliati` | کد عملیاتی | **line number** 1..n (use as the line key) |
| `sharhkala` | عنوان کالا | item description (free text; may contain newlines, Latin text, inch marks `"`) |
| `currencyField1` | برآورد قیمت (میلیون ریال) | estimate in million rials; **ASSUMPTION: unreliable** (the same value repeated on every line was observed) — display only, never sum silently |
| `meghdar` | مقدار | quantity |
| `vahedkala` | واحد کالا | unit (`عدد`, `متر`, `لیتر`, `بسته`, `دست`, `کیلوگرم`, `گالن`, …) |
| `shomaretabaghehbandi` | شماره طبقه بندی | classification number; empty in all samples |

There is **no MESC column in Form 23**. Forms with no items have one fully empty row — drop rows whose `sharhkala` and `meghdar` are both empty.

#### Sheet 3 — request serial (one row per form)

`FormNumber`, `shoreserial1` (شماره سریال درخواست, 12 digits = 7-digit center + last 5 digits of the order file number), `shomaremarkaz` (شماره مرکز درخواست, 7 digits), `tedadaghlam` (تعداد اقلام), `vahedkala_93` (واحد کالا). Mostly empty. **ASSUMPTION:** `shomaremarkaz` equals `markaz1`; verify.

#### Sheet 4 — purchase execution (one row per form)

`FormNumber`, `modatzamankharid` (مدت زمان خرید به روز), `shomareresid_90` (**شماره 67M**), `shomareresid` (**شماره رسید انبار 44M**), `mablaghkharid` (مبلغ خرید, million rials), `satehkharid11` (سطح خرید), `zamankharid`, `nameforoshandeh`, `shomarehhamrah`, `emilforoshandeh`, `addressforashandeh`, `ravalkharid` (**آیا روند این خرید ادامه دارد**: `بلی`/`خیر`), `textField1`.
**Contains test/placeholder data** (values `1`, date `1398/04/01`, phone `1111111111`). Treat a value as placeholder if it matches the placeholder list in section 6. Do not trust `shomareresid_90` as a link to Form 67; the reliable link is from the Form 67 side.

### 4.3 Form 67 export (2 sheets, keyed by `FormNumber`)

**Sheet signatures:** S1 contains `SHOMARESERIYAl`; S2 contains `ITEMDESCRIPTION`.

#### Sheet 1 — header, one row per form (38 columns)

| # | Key | Persian label | Meaning / notes |
|---|---|---|---|
| 1–10 | `FormNumber`, `Serial`, `FormStatus`, `FormStatusReason`, `CreateDate`, `CreateDatePersian`, `Creator`, `Applicant`, `AcceptanceDate`, `PersianAcceptanceDate` | same as Form 23 | **`AcceptanceDate` here is text `DD/MM/<Jalali year> hh:mm:ss ق.ظ/ب.ظ`; do NOT parse it. Use `PersianAcceptanceDate` (`1404/08/12 00:03:04`).** Status values seen: `پیش نویس`, `در جریان`, `تایید نهایی` |
| 11 | `SHOMARESERIYAl` | شماره سریال | usually empty |
| 12 | `shomarehdarkhast` | شماره درخواست | request serial (7-digit center + last 5 of order number = 12 digits; sometimes a 14-digit line code). **Often damaged: scientific notation (`1.1107E+11`) and lost leading zeros** |
| 13 | `shomaremovaghat` | شماره رسید موقت | temporary receipt no., e.g. `33008505` = warehouse 33 + serial; may contain `.33`-style hacks for two receipts |
| 14 | `shomarehanbar` | شماره انبار | e.g. `33` |
| 15 | `tedad` | تعداد | header-level count; semantics unclear (**ASSUMPTION: number of lines or total quantity — verify**) |
| 16 | `shomarehsefaresh` | شماره پرونده سفارش | **order file number** (8 digits, no prefix) — header-level join key to Form 23 |
| 17 | `noekharid` | نوع خرید | e.g. `AD` (same code family as Form 23 `manbakharid`) |
| 18 | `shomareh44m` | سریال 44M | |
| 19 | `tarikh` | تاریخ | **default placeholder `1398/02/14 00:00` appears even on approved forms; never use as the delivery date** |
| 20 | `tozihat` | توضیحات در صورت لزوم | |
| 21 | `tozihat1lozom` | توضیحات در صورت لزوم | often holds the free-text description of the delivery |
| 22 | `kharid_15_4` | نام رئیس واحد | |
| 23 | `namemoteghazi` | نام متقاضی | |
| 24 | `tozihat1lozom_78` | توضیحات | |
| 25 | `namemodir` | نام مدیر اداره متقاضی | |
| 26 | `tozihat1lozom188` | توضیحات | |
| 27 | `reisanbar_86_90` | کارمند دریافت کالا | |
| 28 | `reisanbar_69` | سرپرست دریافت کالا | |
| 29 | `tozihat1lozom_83` | توضیحات | |
| 30 | `kharid` | نام مدیر واحد | |
| 31 | `kharid_15` | نام رئیس واحد | |
| 32 | `tozihat1lozom_26` | توضیحات | |
| 33 | `reisanbar` | رئیس عملیات کالا و انبار | |
| 34 | `tozihat1lozom79` | توضیحات | |
| 35 | `reisanbar_86` | کارمند دریافت کالا | |
| 36 | `nametahvil` | نام تحویل گیرنده | final receiver, format "First Last" |
| 37 | `shomarepersoneli` | شماره پرسنلی | personnel number — **personal data, never put in published outputs** |
| 38 | `namevahed` | نام واحد تحویل گیرنده | **the real receiving unit** (برق, HSE, ابزار دقیق, …). `Applicant` may be a planning technician creating forms for others, so use `namevahed` for unit analysis |

#### Sheet 2 — item lines (many rows per form)

Columns A..K: `FormNumber`(A), `quantity`(B), `UNIT1`(C), `MESC`(D), `ITNO`(E), `ITEMDESCRIPTION`(F), `shomaredarkhast`(G, **Form 23 request/order number**), `quantity_1`(H), `UNIT2`(I), `MESC_42`(J), `ITNO_30`(K).

- **User statement (confirmed): column H is the quantity (a number) and the next column I is its unit.** Example values: `50 متر`, `4 عدد`, `15 گالن`, `10 کیلوگرم`, `3 کیلوگرم`. Many different fill patterns exist between the B/C group and the H/I group.
  **Rule: quantity = H, unit = I; if H is empty fall back to B and C. If both groups are present and differ, flag `QTY_GROUP_CONFLICT`.** Phase 0 must report how often each pattern occurs.
- `MESC` (D) / `MESC_42` (J): **MESC is a standard item code (user statement).** However, in all non-empty samples the code was **14 digits with the structure** `center(7) + last 5 digits of order file number + line number (2, zero-padded)`, e.g. `15208021443601` = center `1520802` + order `23014436` tail `14436` + line `01`. **ASSUMPTION:** such codes are system-generated pseudo-MESCs for items without a catalog code; real catalog MESCs may look different and repeat across orders. Detect pseudo-MESC with the rule in section 7.4 and report the split in Phase 0.
- `shomaredarkhast` (G) appears as `AD-23014409` in some rows and `23014436` in others; sometimes empty (then it is a stock issue or an unlinked delivery).
- Rows with all empty cells exist (draft forms). Descriptions may contain line breaks.
- Some lines are **services**, not goods (`نصب و راه اندازی`, `کابل کشی`, `لوله گذاری`, repair/failure descriptions). Provide a service flag (rule-based keywords + manual override) so remaining quantities of services aren't mixed with goods.

---

## 5. Data-quality issues the app must handle (do not skip)

| Issue | Handling |
|---|---|
| Long numbers stored as numbers/scientific notation/lost leading zero | Read cell values as text. If a cell value is a number, convert with `BigInt`/non-exponential formatting (never `String(1.1107e11)` style). If the text itself is scientific notation (`1.12E+11`), mark `PRECISION_LOST`. Rebuild serials from the order number with zero padding instead of trusting them |
| Mixed Persian/Arabic letters (`ي`/`ی`, `ك`/`ک`), Arabic-Indic and Persian digits, ZWNJ, tatweel, repeated spaces | `normalizeFa()` in section 6 for matching/search. The target header (section 9) itself uses Arabic `ي` in three words — keep exactly as specified |
| Date formats differ per column | section 6 |
| Placeholder dates (`1398/02/14`, `1398/04/01`) and placeholder values (`1`, `1111111111`) | Ignored in calculations, shown in data-quality page |
| Empty placeholder rows in child sheets | Dropped |
| Orphans: `FormNumber` in a child sheet missing from the header sheet (and vice versa) | Report counts; sample exports suggested different max form numbers per sheet |
| Corrections (`bargdarkhastavaliyeh_22 = TRUE`, `eslah`) duplicate an earlier request | section 7.3 |
| Same person in three name formats | `parsePerson()` to {first, last, title}; match on normalized last+first |
| Units mixed (`دست` vs `عدد`, `گالن` vs `لیتر`) | section 7.6 |
| Quote characters inside text | We never go through CSV; keep workbook cell strings as-is |
| Multiple 67 per order; 67 without order | many-to-many; unlinked = "مصرف/برداشت بدون سفارش" |

---

## 6. Normalization & parsing rules

**`normalizeFa(s)`** (for matching/search, never for display): convert to string; `ي→ی`, `ك→ک`, `ۀ→ه`; Persian (`۰-۹`) and Arabic-Indic (`٠-٩`) digits → `0-9`; remove U+200C (ZWNJ), U+0640 (tatweel), U+200F/U+200E marks; collapse whitespace; trim; lowercase Latin.

**Order number** `normalizeOrderNo(x)`: take digits only; expected result is 8 digits starting with `23` (e.g. `AD-23014409` → `23014409`). If the digit string is longer/shorter, return `null` and log `BAD_ORDER_NO`. Canonical display: `${source}-${digits}` where source defaults to `AD` (from `manbakharid` / `noekharid`).

**Line key:** `(orderNo, lineNo)`, where `lineNo` = integer of `koamaliati` (Form 23) or `ITNO`/`ITNO_30` (Form 67).

**Dates** — store a canonical `{jy, jm, jd, hh, mm, ss, iso}`:
- Gregorian text `M/D/YYYY H:mm` (e.g. `12/5/2026 9:08`) → parse month-first. **Cross-check** against the Persian date of the same row and warn if they disagree (catches D/M vs M/D problems).
- Jalali text `YYYY/MM/DD[ HH:mm[:ss]]`.
- Never parse Form 67 `AcceptanceDate`; use `PersianAcceptanceDate`.
- Placeholder list (editable in settings): `1398/02/14`, `1398/04/01`.
- Jalali ↔ Gregorian: use a vendored, tested algorithm (e.g. jalaali-js, MIT) — unit-test round trips and known pairs (e.g. 1405/09/14 = 2026-12-05).

**Status mapping** (editable table, defaults): Form 23 — `پیش نویس` = draft (excluded from "active"); `ثبت`, `در جریان` = in process; `تایید نهایی` = final. Any status containing `رد`/`لغو`/`ابطال` = cancelled (excluded from "active"). Form 67 — only `تایید نهایی` counts as delivered; `در جریان` = "delivery in progress" shown separately; `پیش نویس` ignored. Unknown statuses → listed in data-quality page so the user can map them.

---

## 7. Domain model & algorithms

### 7.1 Tables built in memory

- `orders` — one row per Form 23 `FormNumber` (header + derived fields).
- `orderLines` — one row per Form 23 item line.
- `deliveries` — one row per Form 67 `FormNumber` (header).
- `deliveryLines` — one row per Form 67 item line.
- `links` — computed matches between `deliveryLines` and `orderLines`.
- `issues` — data-quality records `{severity, code, sheet, formNumber, line?, message}`.

### 7.2 Order "has a file number"

`orderNo` exists only after document control assigns `shomarehparvandeh`. Forms without it are **"در انتظار پرونده"**: shown in the app, their lines get a temporary key `PENDING:<FormNumber>:<line>`, and they cannot be linked to deliveries.

### 7.3 Corrections (اصلاحیه)

If a form has `bargdarkhastavaliyeh_22 = TRUE` and a non-empty `eslah` referencing an original form: when the correction is **active** (not draft/cancelled), the original's lines are **superseded** and excluded from "ordered" totals, and the correction's lines replace them. Show the chain in the UI. **ASSUMPTION:** `eslah` contains a form number like `1405/123`; verify the format in Phase 0. If it cannot be resolved, keep both and raise issue `CORRECTION_UNRESOLVED`.

### 7.4 MESC handling

For every order line compute `mescKnown`:
1. `shomaretabaghehbandi` (Form 23 S2) if non-empty;
2. else MESC of any linked Form 67 line (D, else J);
3. else lookup in the user's **MESC reference list** by description match (see 7.7);
4. else `null` → bucket **«بدون MESC»**.

`isPseudoMesc(code, orderNo, lineNo)` is true when the code is exactly 14 digits and digits 8–12 equal the last five digits of `orderNo` and digits 13–14 equal `lineNo` zero-padded. Pseudo-MESCs identify a single order line and are shown as a distinct badge ("کد موقت سیستم"); cross-order aggregation by MESC uses **real** codes only, while pseudo codes aggregate by normalized description if the user enables that option.

### 7.5 Linking deliveries to order lines (priority order)

1. Line level: `normalizeOrderNo(shomaredarkhast)` + `ITNO` → matching `lineNo`.
2. If `ITNO` is empty or does not exist in the order: match on MESC equality inside the same order.
3. If still no match: match on normalized-description similarity inside the same order (token overlap ≥ configurable threshold, default 0.6) — mark `link_confidence = low`, show in review list.
4. If line-level order number is empty, fall back to the header's `shomarehsefaresh` + source `noekharid` to identify the order; then continue with steps 1–3.
5. If the order is still unknown → `unlinked` (**stock issue / unlinked delivery**). Keep them: they feed the consumption analytics and the "unlinked deliveries" review list.
6. If the order is known but no line matches → `order-level unallocated delivery`, flagged.

Cross-check: line-level order number and header-level `shomarehsefaresh` should agree; otherwise issue `LINK_CONFLICT`.

### 7.6 Quantities and units

- `qty_ordered` = `meghdar` (Form 23); `qty_delivered` = sum of Form 67 quantity (H, fallback B) for `link`ed lines whose form status is final.
- `qty_in_progress` = same sum for 67 forms in progress.
- **Unit comparison:** normalize unit strings (`normalizeFa`, alias table: `عدد`/`عدد.`/`قطعه`…). If ordered and delivered units are equal → compute normally. If different → look up the editable **unit conversion table** (`from`, `to`, `factor`); if no entry → mark the row `UNIT_MISMATCH`, show quantities separately, and do NOT compute remaining.
- **Ship no default conversion factors** for ambiguous units such as `گالن`; only identity aliases. The user fills the conversion table.
- Quantities may be decimals; accept `,` and `٫` decimal separators and thousands separators.

### 7.7 Description matching and search index

`searchText = normalizeFa(description + mesc + orderNo + formNumbers + unit + department)`. For fuzzy matching use token sets (split on non-letters/digits, drop stopwords like `به`, `از`, `برای`, `جهت`) — no heavy ML libraries.

### 7.8 Derived measures per order line

- `ordered`, `delivered`, `inProgress`
- `remainingTheoretical = max(ordered − delivered, 0)`
- `overDelivered = max(delivered − ordered, 0)`
- `remainingExpected = remainingTheoretical` **only if the order is active**, i.e. all of: form status not draft/cancelled; not superseded by a correction; has an order number; `ravalkharid` is not `خیر`; not manually closed by the user; otherwise `0`.
- `fulfillment% = delivered / ordered`
- `lineState` ∈ { `در انتظار پرونده`, `باز`, `تحویل جزئی`, `کامل`, `مازاد`, `بسته (با باقیمانده)`, `ناسازگار در واحد`, `بدون اطلاعات` }
- `ageDays` = today − order issue date; `overdueDays` = max(today − need date, 0) when need date is valid and line not complete.
- `isService` flag (7.9).

### 7.9 Goods vs services

Keyword-based default (editable list): `نصب`, `راه اندازی`, `کابل کشی`, `لوله گذاری`, `تعمیر`, `خرابی`, `برنامه نرم افزاری`, `اجرا`, `سرویس`. Flag only; the user can override per line in the UI (stored in mappings).

### 7.10 Aggregation by MESC

For a MESC (real, or pseudo if the option is on): `totalOrdered`, `totalDelivered` (order-linked), `remainingExpected`, `unlinkedIssued` (67 lines with that MESC and no order), `ordersCount`, `lastOrderDate`, `lastDeliveryDate`, `avgLeadTimeDays` (order final approval → delivery final approval). **Only sum across orders when units are identical (or convertible).** Otherwise show per-unit subtotals.

---

## 8. Persistence (IndexedDB, browser-local)

Database `orders-app` with stores:
- `mappings` — editable tables: `unitAliases`, `unitConversions`, `statusMap`, `placeholderDates`, `serviceKeywords`, `deptMap` (applicant title/name pattern → «اداره»), `mescReference` (code, standard description, unit), `manualClosures` (orderNo, reason, date), `lineOverrides` (line key → MESC / isService / unit / note), `legacyOrders` (imported older rows in the 17-column schema).
- `snapshots` — each processing run: timestamp, input file names, row counts, processed tables (or compressed), summary KPIs.
- `settings` — UI preferences (Persian digits, date format, thresholds).

Requirements:
- **Backup / Restore:** export all stores (without raw uploads) to one `.json` file and import it back (merge or replace).
- **Defaults file** `defaults/mappings.default.json` shipped in the repo with **only non-sensitive** content (unit aliases, status map, service keywords, placeholder dates). Never ship real names or department lists.
- **«پاک‌کردن همه داده‌ها»** button wipes IndexedDB.
- **Compare with previous snapshot:** show new orders, newly delivered quantities, orders whose status changed, orders that disappeared.
- Make the "this device only" nature visible in the UI.

---

## 9. Output 1 — «سفارشات» table

One row per Form 23 order (`FormNumber`), sorted by (year, serial) descending by default. Drafts hidden by default (toggle). **Exact column headers (copy verbatim, including the Arabic `ي` in `تاريخ`, `وضعيت`, `رديف`):**

```
شماره نامه (از فرم 23)
شماره فرم سفارشات (سیستمی) (از فرم 23)
واحد (از فرم 23)
متقاضی/اداره (از فرم 23)
متقاضی/نام (از فرم 23)
پروژه / واحد (از فرم 23)
تاريخ صدور (از فرم 23)
وضعيت (از فرم 23)
تعداد در فرم 67
تعداد در فرم 23
شماره 67M
شرح (از فرم 67)
شرح (از فرم 23)
شماره سفارش
تاریخ شمسی (از فرم 23)
تاریخ میلادی (از فرم 23)
رديف
```

| # | Column | Source / rule | Confidence |
|---|---|---|---|
| 1 | شماره نامه | **No clear source column.** Phase 0: search all cells of the real Form 23 file for the value `626263` (known legacy letter number) and for other 5–7 digit numeric strings; report which key holds it if any. Otherwise leave empty, editable manually, and fillable from imported legacy rows | **unknown** |
| 2 | شماره فرم سفارشات (سیستمی) | Form 23 `FormNumber` | certain |
| 3 | واحد | likely `jahatestefadeh_27` (values like `100`, `700A`, `300`, `0`) | **ASSUMPTION** |
| 4 | متقاضی/اداره | no direct field; derive from `deptMap` (applicant job title / manager title → department name), fallback: empty | needs mapping table |
| 5 | متقاضی/نام | `Applicant` → last name (and first name), parsed from "Last First-Title" | certain |
| 6 | پروژه / واحد | purpose text: first non-empty of `jahatestefadeh`, `tozihat2` | **ASSUMPTION** |
| 7 | تاريخ صدور | `CreateDatePersian` (date part) | likely |
| 8 | وضعيت | `FormStatus` (+ `FormStatusReason` as tooltip) | certain |
| 9 | تعداد در فرم 67 | sum of delivered quantity over linked, final 67 lines. If units differ show `—` with a tooltip, never mix units | design decision |
| 10 | تعداد در فرم 23 | sum of ordered quantity over lines (same unit rule) | design decision |
| 11 | شماره 67M | all linked 67 `FormNumber`s joined by ` , ` | certain |
| 12 | شرح (از فرم 67) | linked 67 item descriptions joined by ` , `, truncated to a max length with ` ...` | certain |
| 13 | شرح (از فرم 23) | item titles from Form 23 lines joined by ` , `, truncated with ` ...` | certain |
| 14 | شماره سفارش | `manbakharid` + `-` + `shomarehparvandeh`, e.g. `AD-23014410`; empty if no file number | certain |
| 15 | تاریخ شمسی | **ASSUMPTION:** final approval date (`PersianAcceptanceDate`, date part); empty until approved | **ASSUMPTION** |
| 16 | تاریخ میلادی | Gregorian conversion of column 15 | follows 15 |
| 17 | رديف | running number 1..n of the displayed/exported rows | certain |

Additional **on-screen-only** columns (not in the 17-column export unless the user ticks "ستون‌های تحلیلی"): line count, fulfillment %, remaining expected, state badge, buyer, vendor, need date, urgency, data-quality flags.

UI: sticky header, text search across all columns (using `normalizeFa`), column filters, sorting, row click → detail drawer showing Form 23 lines, linked 67 lines, links with confidence, notes, approval timeline, issues.

**Export:** button «دانلود سفارشات.xlsx» → workbook with sheet `سفارشات` (exact 17 headers, text cells for IDs so Excel does not mangle them), plus optional sheets `ردیف‌های سفارش`, `ردیف‌های تحویل`, `سلامت داده`. Set RTL view when the library supports it. Write form numbers (`1405/9`) and order numbers explicitly as text.

---

## 10. Output 2 — Dashboard

Top bar: «آخرین بارگذاری» (timestamp, file names, row counts), snapshot selector, global search box.

1. **جست‌وجو و نمای کلی** — search by MESC (prefix ok), description, order no., form 23/67 numbers, department, buyer. KPI cards: open orders, open lines, overdue lines, overall fulfillment %, unlinked deliveries, data issues.
2. **کارت MESC** — for one MESC: totals (ordered, delivered, remaining expected, unlinked issued, last order/delivery, avg lead time) and a table of all orders containing it with ordered/delivered/remaining/state and expandable linked 67 forms; timeline chart of orders vs deliveries.
3. **ردیاب سفارش** — per order: stage pipeline (draft → approvals → file assigned → purchase → delivery) from the `datetimeField*`/step dates, who holds it now (`FormStatusReason`), days in current stage.
4. **بک‌لاگ و باقی‌مانده** — open lines ordered by overdue days / urgency / age; slices by department, buyer, vendor, purchase level.
5. **تحویل‌ها و مصرف** — monthly deliveries by unit (`namevahed`) and by MESC, including unlinked stock issues.
6. **سلامت داده** — every issue code with counts and drill-down: unlinked deliveries, lines without MESC, unit mismatches, unresolved corrections, placeholder dates, precision-lost serials, orphans, unknown statuses, conflicting stage types, `QTY_GROUP_CONFLICT`. Include the editors for the mapping tables here (units, status, dept map, MESC reference, manual closure, overrides) with immediate recompute.
7. **زمان‌ها** (optional) — order→delivery lead times and per-stage approval durations.

Shared filters: Jalali year/month, status, department, goods/service, urgency, buyer, unit. Charts must work in RTL and print reasonably.

Privacy inside the app: show personal names only where needed (order detail, filters); never include `shomarepersoneli` in the xlsx export unless the user ticks an explicit option.

---

## 11. Upload & validation UX

- One drop zone accepting multiple files; detect Form 23 vs Form 67 by sheet signatures; show a checklist: «فرم 23 ✔ (۴ شیت)», «فرم 67 ✔ (۲ شیت)», with row counts.
- **Schema check:** each sheet's required keys are listed in `js/schema.js`. If keys are missing, stop with a Persian message naming the sheet and missing keys. If new unknown keys appear, continue and show an informational note.
- Progress indicator while processing; processing must not freeze the UI.
- All user-facing text in Persian; error messages understandable to a non-programmer.

---

## 12. Repository layout

```
/
├─ index.html
├─ css/app.css
├─ js/
│   ├─ main.js            (bootstrap, routing between pages)
│   ├─ worker.js          (parsing + model building off the main thread)
│   ├─ parse/ (readWorkbook.js, detectSheets.js, schema.js)
│   ├─ core/  (normalize.js, jalali.js, dates.js, units.js, person.js, link.js, measures.js, mesc.js, corrections.js)
│   ├─ db.js              (IndexedDB wrapper)
│   ├─ export/ (xlsx.js, backup.js)
│   └─ ui/    (orders-table.js, dashboard/*.js, quality.js, editors/*.js)
├─ vendor/ (xlsx lib, chart lib, fonts, README.md with versions/licenses)
├─ defaults/mappings.default.json
├─ tests/ (unit tests, synthetic fixtures, fixture generator)
├─ docs/ (SPEC.md, DATA_FINDINGS.md)
├─ private-data/          (git-ignored; real exports live here locally)
├─ .gitignore
└─ README.md
```

`.gitignore` must include at least: `private-data/`, `*.xlsx`, `*.xls`, `*.csv`, `*.json` under `tests/real*`, `.DS_Store`. Add a **pre-commit check** (simple script in `scripts/`) that refuses commits containing `.xlsx`/`.xls` files or any file larger than 5 MB, and warns on strings that look like personnel numbers.

Deployment: GitHub Pages from the `main` branch root. Document in README: create repo → push → Settings → Pages → Deploy from branch → `main` / root. Use relative URLs only so it works under `/repo-name/`.

---

## 13. Testing

- **No real data in tests.** Write a fixture generator producing synthetic Form 23 / Form 67 workbooks with the exact keys and the quirks of section 5 (empty rows, `AD-` prefix mixes, scientific notation, lost zero, pseudo-MESC, multi-67 orders, stock issue, correction chain, unit mismatch, placeholder dates, service lines).
- Unit tests (Node or in-browser test page, no heavy framework needed) for: `normalizeFa`, Jalali conversion, date parsing incl. cross-check, `normalizeOrderNo`, `isPseudoMesc`, linking priorities, quantity/unit rules, correction supersession, measures, aggregation by MESC.
- Golden test: fixture → expected `سفارشات` rows and expected KPI values.
- Manual acceptance checklist in `docs/ACCEPTANCE.md`.

---

## 14. Non-functional

- Accessibility basics: keyboard navigation, readable contrast, focus states.
- Large tables virtualized (render only visible rows).
- No console errors; errors reported via a visible Persian message and a "details" expander.
- Code comments in English; UI strings centralized in `js/i18n.fa.js`.

---

## 15. Phases & acceptance criteria

### Phase 0 — Inspect real data (no UI yet)
Using the files in `./private-data/`, write a small local script (Node or browser page) that reads both exports and produces **`docs/DATA_FINDINGS.md`** — containing **no real personal data or row values**, only structure and counts:
- sheet names, row counts, signature detection result;
- confirmation or correction of every column table in section 4;
- full list of distinct `FormStatus` values for both forms and their counts;
- how many cells are numbers vs text for long IDs; scientific-notation counts;
- MESC findings: how many 67 lines have MESC in D / J / empty; share matching the pseudo-MESC rule; any code that looks like a real catalog MESC (pattern description only); whether Form 23 S2 `shomaretabaghehbandi` is ever non-empty;
- quantity-group patterns (B/C vs H/I): counts of each fill pattern and conflicts;
- linking stats: how many 67 lines link by each priority rule, how many are unlinked, orders with 0/1/many 67s, header-vs-line order number agreement;
- `eslah` value format and number of correction forms;
- which column (if any) contains `626263`; candidate sources for `واحد` and `پروژه / واحد`; what `tedad` (67) and `tedadaghlam` (23) actually represent;
- distinct unit strings with counts;
- orphan counts between header and child sheets;
- placeholder value/date frequencies;
- **a list of every ASSUMPTION in this spec marked CONFIRMED / REJECTED / UNKNOWN**, with a recommended spec change for each REJECTED/UNKNOWN.

**Stop and wait for my review.**

### Phase 1 — Engine + سفارشات table + data quality
Upload, detection, validation, normalization, linking, measures, `سفارشات` table with search/sort/filter, detail drawer, `.xlsx` export, «سلامت داده» page (read-only). Tests green on synthetic fixtures. Verified on the real files locally.

### Phase 2 — Persistence & mappings
IndexedDB, mapping editors (units, conversions, statuses, dept map, MESC reference, overrides, manual closure), backup/restore, defaults, clear-all.

### Phase 3 — Dashboard
Pages 1–6 of section 10 with shared filters; MESC card; backlog; consumption.

### Phase 4 — Snapshots & compare, legacy import
Snapshot history, "what changed", import of old yearly workbook rows (17-column schema) into `legacyOrders` with a «منبع» column.

### Phase 5 — Polish
Service worker/offline, print styles, performance (virtualization/worker tuning), README with screenshots (synthetic data only).

**Definition of done (whole project):** drop the two real exports → within a few seconds the `سفارشات` table and dashboard appear; search by a MESC returns ordered/delivered/remaining; export reproduces the 17-column schema; no network request is made while processing (verify in the browser dev-tools Network tab); no real data exists anywhere in the git history.

---

## 16. Glossary

- **MESC** — standard material/equipment item code.
- **23M** — purchase request/order form; **67M** — delivery-to-unit form; **44M** — warehouse receipt.
- **پرونده / شماره پرونده سفارش** — order file number (8 digits `23xxxxxx`), source code `AD`.
- **اصلاحیه** — correction of a previously submitted request.
- **رسید موقت** — temporary receipt.
- **سطح خرید (ماده 11)** — purchase level per article 11 of the transactions regulations.
- **Pseudo-MESC** — 14-digit system-generated code = center(7) + order tail(5) + line(2).
- **Stock issue** — a Form 67 line with no order reference (delivery from existing stock).
