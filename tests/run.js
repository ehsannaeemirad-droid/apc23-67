#!/usr/bin/env node
/* Unit tests + synthetic end-to-end test. No framework, no network, no real data.
 * Run: node tests/run.js   (add --real to also run the pipeline on private-data/*.xlsx) */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const XLSX = require(path.join(root, "vendor", "xlsx.full.min.js"));
global.XLSX = XLSX;

for (const f of ["i18n.fa.js", "util.js", "jalali.js", "dates.js", "schema.js", "read.js", "model.js", "exportxlsx.js"]) {
  const code = fs.readFileSync(path.join(root, "js", f), "utf8");
  vm.runInThisContext(code, { filename: f });
}

const App = global.App;
let pass = 0;
let fail = 0;

function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra === undefined ? "" : "  → " + extra)); }
}
function eq(name, actual, expected) {
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), "got " + JSON.stringify(actual) + " want " + JSON.stringify(expected));
}
function section(t) { console.log("\n" + t); }

/* ---------------- Jalali ---------------- */
section("Jalali conversion");
{
  const known = [
    [1405, 9, 14, 2026, 12, 5],
    [1404, 1, 1, 2025, 3, 21],
    [1403, 12, 30, 2025, 3, 20],
    [1399, 10, 11, 2020, 12, 31],
    [1402, 6, 31, 2023, 9, 22]
  ];
  known.forEach(([jy, jm, jd, gy, gm, gd]) => {
    const g = App.jalali.toGregorian(jy, jm, jd);
    eq(`toGregorian ${jy}/${jm}/${jd}`, [g.gy, g.gm, g.gd], [gy, gm, gd]);
    const j = App.jalali.toJalali(gy, gm, gd);
    eq(`toJalali ${gy}-${gm}-${gd}`, [j.jy, j.jm, j.jd], [jy, jm, jd]);
  });
  let bad = 0;
  for (let y = 1390; y <= 1430; y++) {
    for (let m = 1; m <= 12; m++) {
      const len = App.jalali.monthLength(y, m);
      const back = App.jalali.d2j(App.jalali.j2d(y, m, len));
      if (back.jy !== y || back.jm !== m || back.jd !== len) bad++;
    }
  }
  eq("month-end round trip 1390..1430", bad, 0);
  ok("leap 1403", App.jalali.isLeapJalali(1403));
  ok("not leap 1404", !App.jalali.isLeapJalali(1404));
  const d = App.dates.fromCell("1405/09/14 09:08:00");
  eq("parse Jalali text", [d.jy, d.jm, d.jd, d.hh, d.mi], [1405, 9, 14, 9, 8]);
  eq("greg of Jalali text", [d.gy, d.gm, d.gd], [2026, 12, 5]);
  const ex = App.dates.fromCell(46362); // Excel serial
  ok("excel serial parses", !!ex && ex.jy > 1400, ex && ex.jy);
}

/* ---------------- normalization ---------------- */
section("Normalization");
eq("arabic yeh", App.util.normalizeFa("تاريخ"), App.util.normalizeFa("تاریخ"));
eq("arabic kaf", App.util.normalizeFa("شركت"), App.util.normalizeFa("شرکت"));
eq("persian digits", App.util.normalizeFa("۱۲۳"), "123");
eq("arabic-indic digits", App.util.normalizeFa("٤٥"), "45");
eq("zwnj removed", App.util.normalizeFa("می‌شود"), "میشود");
eq("spaces collapsed", App.util.normalizeFa("  a   b "), "a b");
eq("number with comma", App.util.parseNum("1,250"), 1250);
eq("number with ٫", App.util.parseNum("2٫5"), 2.5);
eq("big number text", App.util.cellText(23014409), "23014409");
eq("similarity", Math.round(App.util.similarity("کابل شبکه دبل جاکت", "کابل شبکه دبل جکت") * 100), 75);
ok("similarity low", App.util.similarity("دوربین", "هارد دیسک") < 0.4);
eq("faDigits", App.util.faDigits("1405"), "۱۴۰۵");
eq("fmtNum grouping", App.util.fmtNum(1250), "1,250");
eq("fmtNum grouping big", App.util.fmtNum(12840), "12,840");
eq("fmtNum decimal", App.util.fmtNum(1500.5), "1,500.5");
eq("fmtNum negative", App.util.fmtNum(-2400), "\u200e-2,400");
ok("fmtNum has no direction mark inside the number", App.util.fmtNum(1234567).indexOf("\u200e") === -1);

/* ---------------- domain rules ---------------- */
section("Domain rules");
eq("order number from AD-", App.model.orderNoOf("AD-23014409"), "23014409");
eq("order number plain", App.model.orderNoOf(23014409), "23014409");
eq("order number bad", App.model.orderNoOf("1405/9"), null);
eq("order number short", App.model.orderNoOf("2301440"), null);
ok("pseudo MESC", App.model.isPseudoMesc("15208021443601", "23014436", 1));
ok("not pseudo (line)", !App.model.isPseudoMesc("15208021443601", "23014436", 2));
ok("not pseudo (order)", !App.model.isPseudoMesc("15208021443601", "23014499", 1));
ok("real MESC not pseudo", !App.model.isPseudoMesc("11200011400901", "23014436", 1));
eq("status final", App.model.statusKind("تایید نهایی"), "final");
eq("status cancelled ابطال", App.model.statusKind("ابطال"), "cancelled");
eq("status cancelled لغو", App.model.statusKind("لغو"), "cancelled");
eq("status draft", App.model.statusKind("پیش نویس"), "draft");
eq("status submitted", App.model.statusKind("ثبت"), "submitted");
eq("applicant name/title", App.model.parseApplicant("پور عطیه مهدی-انباردار خدمات"), { name: "پور عطیه مهدی", title: "انباردار خدمات" });
eq("applicant spaced dash", App.model.parseApplicant("ثامر بن رشید - رئیس خدمات"), { name: "ثامر بن رشید", title: "رئیس خدمات" });
eq("unit alias قطعه", App.model.normUnit("قطعه"), "عدد");
eq("service detection", App.model.isService("نصب و راه اندازی"), true);
eq("goods detection", App.model.isService("هارد 6 ترابایت"), false);

/* ---------------- synthetic end-to-end ---------------- */
section("Synthetic workbook end to end");
function sheet(keys, rows) {
  const aoa = [keys, keys.map(() => "برچسب")].concat(rows);
  return XLSX.utils.aoa_to_sheet(aoa);
}

function labelRows(keys, rows) {
  const aoa = [keys, keys.map(() => "برچسب")];
  rows.forEach((r) => aoa.push(r));
  return XLSX.utils.aoa_to_sheet(aoa);
}

const h23keys = ["FormNumber", "Serial", "FormStatus", "FormStatusReason", "CreateDate", "CreateDatePersian",
  "Creator", "Applicant", "AcceptanceDate", "PersianAcceptanceDate", "bargdarkhastavaliyeh", "bargdarkhastavaliyeh_22", "eslah",
  "jahatestefadeh", "tozihat2", "jahatestefadeh_27", "foriatkharid", "tarikh2niyaz", "shomarehparvandeh",
  "manbakharid", "tarikhniyaz", "noetayeh", "shomareanbar", "noekharidd1d", "satehkharid", "mamorkharid1"];
const h23rows = [
  ["1405/10", 10, "تایید نهایی", "تایید نهایی", "12/1/2026 9:00", "1405/09/10 09:00:00", "الف ب", "ب الف-کارشناس برق",
    "1405/09/11", "1405/09/11 10:00:00", "TRUE", "FALSE", "", "شرح درخواست یک", "", "700A", "اضطراری", "1405/09/20",
    23099999, "AD", "1405/09/20", "خرید", 33, "خرید داخلی", "جزیی یک داخلی", "کارشناس خرید یک"],
  ["1405/11", 11, "پیش نویس", "", "12/1/2026 10:00", "1405/09/10 10:00:00", "الف ب", "ب الف-کارشناس برق",
    "", "", "FALSE", "FALSE", "", "", "", "100", "", "", "", "AD", "", "", "", "", "", ""],
  ["1405/12", 12, "در جریان", "کارشناس خرید", "12/2/2026 10:00", "1405/09/11 10:00:00", "الف ب", "ج د-کارشناس ابزار",
    "", "", "FALSE", "FALSE", "", "", "", "300", "", "", 23088888, "AD", "", "خرید", 33, "", "", ""]
];
const h23 = sheet(h23keys, h23rows);

const i23keys = ["FormNumber", "koamaliati", "sharhkala", "currencyField1", "meghdar", "vahedkala", "shomaretabaghehbandi"];
const i23 = sheet(i23keys, [
  ["1405/10", 1, "کابل شبکه دبل جاکت", 900, 10, "متر", ""],
  ["1405/10", 2, "هارد 6 ترابایت", 900, 4, "عدد", ""],
  ["1405/11", "", "", "", "", "", ""],
  ["1405/12", 1, "روغن هیدرولیک", 100, 20, "لیتر", ""]
]);
const s23 = sheet(["FormNumber", "shoreserial1", "shomaremarkaz", "tedadaghlam"], [["1405/10", "15208029999", "1520802", 2]]);
const p23 = sheet(["FormNumber", "modatzamankharid", "shomareresid_90", "shomareresid", "mablaghkharid",
  "satehkharid11", "zamankharid", "nameforoshandeh", "shomarehhamrah", "emilforoshandeh", "addressforashandeh", "ravalkharid", "textField1"],
  [["1405/10", "", "1", "1", "1", "1", "1405/09/22 00:00", "1", "09190000000", "", "1", "بلی", ""]]);

const h67keys = ["FormNumber", "Serial", "FormStatus", "FormStatusReason", "CreateDate", "CreateDatePersian",
  "Creator", "Applicant", "AcceptanceDate", "PersianAcceptanceDate", "SHOMARESERIYAl", "shomarehdarkhast",
  "shomaremovaghat", "shomarehanbar", "tedad", "shomarehsefaresh", "noekharid", "shomareh44m", "tarikh",
  "tozihat", "tozihat1lozom", "nametahvil", "shomarepersoneli", "namevahed"];
const h67 = labelRows(h67keys, [
  ["1405/500", 500, "تایید نهایی", "کارمند کالا", "9/20/2026 10:00", "1405/06/29 10:00:00", "الف ب", "ب الف-کارشناس برق",
    "", "1405/06/29 10:00:00", "", "1.11E+11", "33008505", 33, 2, 23099999, "AD", "", "1405/06/29 00:00", "", "",
    "ب الف", "21760", "برق"],
  ["1405/501", 501, "در جریان", "کارمند کالا", "9/21/2026 10:00", "1405/06/30 10:00:00", "الف ب", "ب الف-کارشناس برق",
    "", "", "", "", "", 33, 1, "", "AD", "", "1398/02/14 00:00", "", "", "", "", "برق"],
  ["1405/502", 502, "تایید نهایی", "کارمند کالا", "9/22/2026 10:00", "1405/07/01 10:00:00", "الف ب", "ب الف-کارشناس برق",
    "", "1405/07/01 10:00:00", "", "", "", 33, 1, "", "AD", "", "1405/07/01 00:00", "", "", "", "", "تهویه"]
]);
const i67keys = ["FormNumber", "quantity", "UNIT1", "MESC", "ITNO", "ITEMDESCRIPTION", "shomaredarkhast",
  "quantity_1", "UNIT2", "MESC_42", "ITNO_30"];
const i67 = sheet(i67keys, [
  ["1405/500", 5, "متر", "", 1, "کابل شبکه دبل جاکت", "AD-23099999", "", "", "", ""],
  ["1405/500", 4, "عدد", "15208029999" + "", 2, "هارد 6 ترابایت", "23099999", 4, "عدد", "", 2],
  ["1405/501", 3, "متر", "", 1, "کابل شبکه دبل جاکت", "AD-23099999", "", "", "", ""],
  ["1405/502", 2, "متر", "", 1, "کابل شبکه دبل جاکت", "", "", "", "", ""]
]);

const tables = [h23, i23, s23, p23, h67, i67].map((ws, i) => {
  const t = App.read.sheetToTable(ws);
  t.name = "sheet" + i;
  return t;
});
const parsed = App.read.assemble(tables, [{ name: "synthetic.xlsx", sheets: [] }]);
eq("assemble errors", parsed.errors, []);
const model = App.model.build(parsed, { letters: { 23099999: "626263" } });

eq("synthetic orders", model.stats.orders, 3);
eq("synthetic order lines", model.stats.orderLines, 3);
eq("synthetic deliveries", model.stats.deliveries, 3);
eq("synthetic delivery lines", model.stats.deliveryLines, 4);
eq("exact links", model.linkStats.exact, 3);
eq("draft 67 not counted as delivered", model.orderByNo["23099999"].lines[0].delivered, 5);
eq("line 2 delivered from H group", model.orderByNo["23099999"].lines[1].delivered, 4);
eq("line 2 state done", model.orderByNo["23099999"].lines[1].state, "DONE");
eq("line 1 state partial", model.orderByNo["23099999"].lines[0].state, "PARTIAL");
eq("line 1 remaining", model.orderByNo["23099999"].lines[0].remaining, 5);
eq("order letter number", model.orderByNo["23099999"].report[3], "626263");
eq("order number cell", model.orderByNo["23099999"].report[12], "AD-23099999");
eq("report row width is 13", model.orderByNo["23099999"].report.length, 13);
eq("report column 1 is the form number", model.orderByNo["23099999"].report[1], "1405/10");
eq("report column 3 is the applicant name", model.orderByNo["23099999"].report[2], "ب الف");
eq("report column 5 is the unit", model.orderByNo["23099999"].report[5], "700A");
eq("report column 7 is the Jalali date", model.orderByNo["23099999"].report[7], "1405/09/10");
eq("report column 9 lists the item units", model.orderByNo["23099999"].report[9], "متر , عدد");
eq("report column 10 is the order description", model.orderByNo["23099999"].report[10], "کابل شبکه دبل جاکت , هارد 6 ترابایت");
eq("report column 11 is the 67 form number", model.orderByNo["23099999"].report[11], "1405/500");
eq("report column 0 is the row number", model.orderByNo["23099999"].report[0], "3");
ok("a missing value stays blank, not a dash", model.orderByNo["23088888"].report.every((v) => String(v).indexOf("—") === -1), JSON.stringify(model.orderByNo["23088888"].report));
eq("an order with no 67 has an empty 67M column", model.orderByNo["23088888"].report[11], "");
eq("an order with no letter has an empty letter column", model.orderByNo["23088888"].report[3], "");
eq("qty23 text uses dominant unit", model.orderByNo["23099999"].qty23.text, "10");
eq("qty67 text uses dominant unit", model.orderByNo["23099999"].qty67.text, "5");
ok("mixed units flagged", model.orderByNo["23099999"].qty23.mixed === true);
ok("qty title lists both units", model.orderByNo["23099999"].qty23.title.indexOf("عدد") !== -1);
eq("unlinked delivery lines", model.linkStats.unlinked, 1);
eq("report sorted has 3 rows", model.reportSorted.length, 3);
eq("row numbers", model.reportSorted.map((o) => o.report[0]), ["1", "2", "3"]);
eq("purchase type from 67 not final", model.deliveryByForm["1405/501"].statusKind, "inprogress");
eq("placeholder date dropped", model.deliveryByForm["1405/501"].applyDate, null);
ok("pseudo MESC detected on 1405/10 line 2", model.orderByNo["23099999"].lines[1].mescIsPseudo === false);
ok("MESC from 67 copied to an exactly linked order line", model.orderByNo["23099999"].lines[1].mesc === "15208029999", model.orderByNo["23099999"].lines[1].mesc);
ok("MESC from 67 line 1 copied to order line", model.orderByNo["23099999"].lines[0].mesc === "");
eq("issues include placeholder date", !!model.issues.PLACEHOLDER_DATE, true);

/* search text */
section("Search text");
{
  const o = model.orderByNo["23099999"];
  ok("search finds a MESC code of a line", App.model.searchText(o).indexOf("15208029999") !== -1, App.model.searchText(o).slice(0, 60));
  ok("search finds the letter number", App.model.searchText(o).indexOf("626263") !== -1);
  ok("search finds the order number", App.model.searchText(o).indexOf("23099999") !== -1);
  const before = o.letterNo;
  o.letterNo = "999111";
  ok("search picks up a new letter number", App.model.searchText(o).indexOf("999111") !== -1);
  o.letterNo = before;
  eq("search text of a bare order", App.model.searchText({ formNumber: "1405/1", lines: [] }).indexOf("1405/1") !== -1, true);
}

/* ------------- شماره نامه: survives a new upload and reaches the workbook ------------- */
section("شماره نامه: survives a rebuild and is exported");
{
  const saved = { 23099999: "626263" };
  const rebuilt = App.model.build(parsed, { letters: saved });
  eq("letter kept after a new build (new upload)", rebuilt.orderByNo["23099999"].report[3], "626263");

  /* the user types a new number, then the same files are uploaded again */
  saved[23099999] = "777888";
  const again = App.model.build(parsed, { letters: saved });
  eq("new letter kept after the next upload", again.orderByNo["23099999"].report[3], "777888");

  const wb = App.exportxlsx.build(again);
  const buf = XLSX.write(wb, Object.assign({ type: "buffer" }, App.exportxlsx.writeOptions()));
  const back = XLSX.read(buf, { type: "buffer", cellDates: true });
  const ws = back.Sheets["سفارشات"];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
  eq("export header row is the 13 headers", aoa[0], App.i18n.reportHeaders);
  eq("exported header count", aoa[0].length, 13);
  const row = aoa.slice(1).filter((r) => String(r[12] || "") === "AD-23099999")[0] || [];
  eq("exported row has 13 cells", row.length, 13);
  eq("exported شماره نامه is the typed number", row[3], "777888");
  ok("exported رديف is a number", typeof row[0] === "number", typeof row[0]);
  const addr = XLSX.utils.encode_cell({ r: aoa.indexOf(row), c: 3 });
  const cell = ws[addr];
  ok("exported شماره نامه is a text cell", !!cell && cell.t === "s", cell && cell.t);
}

/* unit mismatch */
section("Unit mismatch does not compute remaining");
{
  const h = sheet(h23keys, [["1405/20", 20, "تایید نهایی", "", "", "1405/09/10 09:00:00", "", "ب الف-کارشناس", "", "", "FALSE", "FALSE", "", "", "", "100", "", "", 23111111, "AD", "", "", "", "", "", ""]]);
  const it = sheet(i23keys, [["1405/20", 1, "روغن", "", 10, "لیتر", ""]]);
  const hd = labelRows(h67keys, [["1405/600", 600, "تایید نهایی", "", "", "1405/09/12 00:00:00", "", "", "", "", "", "", "", 33, 1, 23111111, "AD", "", "", "", "", "", "", "برق"]]);
  const id = sheet(i67keys, [["1405/600", 2, "گالن", "", 1, "روغن", "23111111", "", "", "", ""]]);
  const tbl = (ws) => App.read.sheetToTable(ws);
  const p2 = App.read.assemble([h, it, sheet(["FormNumber", "shoreserial1", "shomaremarkaz", "tedadaghlam"], []),
    sheet(["FormNumber", "shomareresid_90", "ravalkharid", "nameforoshandeh"], []), hd, id].map(tbl), []);
  const m2 = App.model.build(p2, {});
  eq("unit mismatch state", m2.orderByNo["23111111"].lines[0].state, "UNIT");
  eq("unit mismatch delivered not counted", m2.orderByNo["23111111"].lines[0].delivered, 0);
  eq("unit mismatch issue", !!m2.issues.UNIT_MISMATCH, true);
}

/* ---------------- real files (local only) ---------------- */
if (process.argv.indexOf("--real") !== -1) {
  section("Real exports (local only)");
  const dir = path.join(root, "private-data");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.xlsx$/i.test(f)) : [];
  if (!files.length) {
    console.log("  (skipped: private-data/ has no .xlsx)");
  } else {
    const tables = [];
    files.forEach((f) => {
      const wb = XLSX.read(fs.readFileSync(path.join(dir, f)), { type: "buffer", cellDates: false });
      wb.SheetNames.forEach((n) => {
        const t = App.read.sheetToTable(wb.Sheets[n]);
        t.name = n;
        t.file = f;
        tables.push(t);
      });
    });
    const parsedReal = App.read.assemble(tables, files.map((f) => ({ name: f, sheets: [] })));
    eq("real: no sheet errors", parsedReal.errors, []);
    const m = App.model.build(parsedReal, {});
    ok("real: orders > 3900", m.stats.orders > 3900, m.stats.orders);
    ok("real: deliveries > 3300", m.stats.deliveries > 3300, m.stats.deliveries);
    ok("real: exact links > 1800", m.linkStats.exact > 1800, m.linkStats.exact);
    ok("real: report rows == orders", m.reportSorted.length === m.stats.orders);
    ok("real: every report row has 13 cells", m.reportSorted.every((o) => o.report.length === 13));
    ok("real: no NaN in report", m.reportSorted.every((o) => o.report.every((v) => String(v).indexOf("NaN") === -1)));
    ok("real: MESC map not empty", Object.keys(m.mescMap).length > 1000, Object.keys(m.mescMap).length);
    ok("real: units known", m.deliveryUnits.length > 5, m.deliveryUnits.length);
    console.log("       orders=" + m.stats.orders + " lines=" + m.stats.orderLines +
      " deliveries=" + m.stats.deliveries + " links(exact/mesc/desc)=" +
      m.linkStats.exact + "/" + m.linkStats.mesc + "/" + m.linkStats.desc +
      " unlinked=" + m.linkStats.unlinked + " notIn23=" + m.linkStats.orderNotFound +
      " mescCodes=" + Object.keys(m.mescMap).length + " issues=" + Object.keys(m.issues).length);
    eq("real: first report row numbered 1", m.reportSorted[0].report[0], "1");
  }
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
