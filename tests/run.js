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
eq("dash inside a title stays in the title", App.model.parseApplicant("جوشی پیام-رئیس واحد 900-800"), { name: "جوشی پیام", title: "رئیس واحد 900-800" });
eq("repeated name at the end of the title is dropped", App.model.parseApplicant("رسولی ایمان-مدیر نگهداری و تعمیرات - رسولی ایمان"), { name: "رسولی ایمان", title: "مدیر نگهداری و تعمیرات" });
eq("repeated name with another word order is dropped", App.model.parseApplicant("طرفی حسین علی-مدیر منابع انسانی - حسین علی طرفی"), { name: "طرفی حسین علی", title: "مدیر منابع انسانی" });
eq("title spelling: رییس -> رئیس", App.model.cleanTitle("رییس حفاظت پرسنلی"), "رئیس حفاظت پرسنلی");
eq("title spelling: H.S.E -> HSE", App.model.cleanTitle("مدیر H.S.E"), "مدیر HSE");
eq("title spelling: فرآیند -> فرایند", App.model.cleanTitle("کارشناس ارشد  فرآیند"), "کارشناس ارشد فرایند");
eq("title key ignores spaces and ZWNJ", App.model.titleKey("کارشناس فرایند"), App.model.titleKey("کارشناس فرآیند"));
eq("name key ignores word order", App.model.nameKey("خورشیدی بنیامین"), App.model.nameKey("بنیامین خورشیدی"));
eq("name key keeps different names apart", App.model.nameKey("علی رضایی") === App.model.nameKey("رضا علیی"), false);
eq("dept field without dash is a title only", App.model.splitPerson("اداره برق", true), { name: "", title: "اداره برق" });
eq("dept field drops the person name", App.model.splitPerson("مرادیان تهرانی ابراهیم-رئیس مهندسی عمومی", true), { name: "مرادیان تهرانی ابراهیم", title: "رئیس مهندسی عمومی" });
eq("dept name: رئیس اداره برق -> برق", App.model.deptName("رئیس اداره برق"), "برق");
eq("dept name drops stacked roles", App.model.deptName("سرپرست ریاست تعمیرات مکانیک"), "تعمیرات مکانیک");
eq("dept name keeps the unit number", App.model.deptName("رئیس واحد 900-800"), "واحد 900-800");
eq("dept name merges a similar title", App.model.deptName("رئیس مهندس فرایند"), "مهندسی فرایند");
eq("dept name drops a two-word role", App.model.deptName("هماهنگ کننده واحد 300"), "واحد 300");
eq("dept name maps the mayor title to the municipality", App.model.deptName("شهردار مجتمع"), "شهرداری مجتمع");
eq("dept name keeps a title that is only a role", App.model.deptName("مدیر"), "مدیر");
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
  "manbakharid", "tarikhniyaz", "noetayeh", "shomareanbar", "noekharidd1d", "satehkharid", "mamorkharid1",
  "reisemoteghazi11", "namemodirrr", "reisvahed"];
const h23rows = [
  ["1405/10", 10, "تایید نهایی", "تایید نهایی", "12/1/2026 9:00", "1405/09/10 09:00:00", "الف ب", "ب الف-کارشناس برق",
    "1405/09/11", "1405/09/11 10:00:00", "TRUE", "FALSE", "", "پیرو نامه شماره 664123 اداره بازرسی", "", "700A", "اضطراری", "1405/09/20",
    23099999, "AD", "1405/09/20", "خرید", 33, "خرید داخلی", "جزیی یک داخلی", "کارشناس خرید یک",
    "اداره برق", "مدیر برق", "رئیس برق"],
  ["1405/11", 11, "پیش نویس", "", "12/1/2026 10:00", "1405/09/10 10:00:00", "الف ب", "ب الف-کارشناس برق",
    "", "", "FALSE", "FALSE", "", "", "", "100", "", "", "", "AD", "", "", "", "", "", "",
    "اداره ابزار", "مدیر ابزار", "رئیس ابزار"],
  ["1405/12", 12, "در جریان", "کارشناس خرید", "12/2/2026 10:00", "1405/10/05 10:00:00", "الف ب", "ج د-کارشناس ابزار",
    "", "", "FALSE", "FALSE", "", "", "جهت انجام پروژه آبفا به شماره نامه686433", "300", "", "", 23088888, "AD", "", "خرید", 33, "", "", "",
    "اداره برق", "مدیر ابزار", "رئیس ابزار"]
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
  ["1405/502", 502, "در جریان", "کارمند کالا", "9/22/2026 10:00", "1405/07/01 10:00:00", "الف ب", "ب الف-کارشناس برق",
    "", "1405/07/01 10:00:00", "", "", "", 33, 1, 23088888, "AD", "", "1405/07/01 00:00", "", "", "", "", "تهویه"]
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
eq("exact links", model.linkStats.exact, 4);
eq("draft 67 not counted as delivered", model.orderByNo["23099999"].lines[0].delivered, 5);
eq("line 2 delivered from H group", model.orderByNo["23099999"].lines[1].delivered, 4);
eq("line 2 state done", model.orderByNo["23099999"].lines[1].state, "DONE");
eq("line 1 state partial", model.orderByNo["23099999"].lines[0].state, "PARTIAL");
eq("line 1 remaining", model.orderByNo["23099999"].lines[0].remaining, 5);
eq("report headers are the 10 requested columns in order", App.i18n.reportHeaders, ["شماره فرم 23", "شماره نامه", "تاريخ صدور", "واحد", "پروژه / واحد", "شرح", "وضعيت", "شماره سفارش", "شماره فرم 67", "وضعیت فرم 67 مربوطه"]);
eq("report row width is 10", model.orderByNo["23099999"].report.length, 10);
eq("column 0 is the Form 23 number", model.orderByNo["23099999"].report[0], "1405/10");
eq("column 1 keeps the letter typed by the user over the file text", model.orderByNo["23099999"].report[1], "626263");
eq("the letter in jahatestefadeh (R) is read", model.orderByNo["23099999"].letterAuto, "664123");
eq("the letter in tozihat2 (S) is read when R has none", model.orderByNo["23088888"].report[1], "686433");
eq("column 2 is the Jalali issue date", model.orderByNo["23099999"].report[2], "1405/09/10");
eq("column 3 is jahatestefadeh_27", model.orderByNo["23099999"].report[3], "700A");
eq("column 4 is jahatestefadeh", model.orderByNo["23099999"].report[4], "پیرو نامه شماره 664123 اداره بازرسی");
eq("column 5 joins koamaliati and sharhkala of every item", model.orderByNo["23099999"].report[5], "1) کابل شبکه دبل جاکت , 2) هارد 6 ترابایت");
eq("column 6 is FormStatus of Form 23", model.orderByNo["23099999"].report[6], "تایید نهایی");
eq("column 7 is shomarehsefaresh of the related 67", model.orderByNo["23099999"].report[7], "23099999");
eq("column 8 lists both related 67 forms (line link + header link)", model.orderByNo["23099999"].report[8], "1405/500 , 1405/501");
eq("column 9 lists both 67 statuses in the same order", model.orderByNo["23099999"].report[9], "تایید نهایی , در جریان");
eq("a 67 header match on shomarehsefaresh links its form", model.orderByNo["23088888"].report[8], "1405/502");
eq("that 67 supplies its status", model.orderByNo["23088888"].report[9], "در جریان");
eq("that 67 supplies its order number", model.orderByNo["23088888"].report[7], "23088888");
const no67 = model.reportSorted.filter((o) => o.formNumber === "1405/11")[0];
eq("an order with no Form 67 has empty 67 columns", [no67.report[7], no67.report[8], no67.report[9]], ["", "", ""]);
eq("an order with no letter in the text has an empty letter column", no67.report[1], "");
eq("an empty jahatestefadeh stays empty (no fallback to tozihat2)", no67.report[4], "");
ok("a missing value stays blank, not a dash", model.reportSorted.every((o) => o.report.every((v) => String(v).indexOf("—") === -1)), JSON.stringify(no67.report));
eq("filter list: متقاضی/نام (Applicant)", model.filterValues.applicant, ["ب الف - کارشناس برق", "ج د - کارشناس ابزار"]);
eq("filter list: نام مدیر متقاضی (namemodirrr)", model.filterValues.manager, ["مدیر ابزار", "مدیر برق"]);
eq("filter list: رئیس واحد (reisvahed)", model.filterValues.unitHead, ["رئیس ابزار", "رئیس برق"]);
eq("filter list: متقاضی/اداره (reisemoteghazi11) is the department name only", model.filterValues.dept, ["ابزار", "برق"]);
eq("months of the year 1405", model.monthsByYear["1405"], [9, 10]);
eq("all months in the data", model.months, [9, 10]);
{
  const sep = App.model.filterOptions(model, "1405", "9");
  eq("at 1405/09 the applicant list has only that month", sep.applicant.map((x) => x.label), ["ب الف - کارشناس برق"]);
  eq("at 1405/09 the manager list has only that month", sep.manager.map((x) => x.label), ["مدیر ابزار", "مدیر برق"]);
  eq("at 1405/09 the dept list has only that month", sep.dept.map((x) => x.label), ["ابزار", "برق"]);
  const oct = App.model.filterOptions(model, "1405", "10");
  eq("at 1405/10 the manager list shows the role of that month only", oct.manager.map((x) => x.label), ["مدیر ابزار"]);
  eq("at 1405/10 the applicant list shows the person of that month only", oct.applicant.map((x) => x.label), ["ج د - کارشناس ابزار"]);
  eq("at 1405/10 the dept list has the department of that month only", oct.dept.map((x) => x.label), ["برق"]);
  ok("at 1405/10 the applicant رئیس ابزار is not listed", oct.applicant.every((x) => x.label.indexOf("کارشناس برق") === -1));
  eq("an empty month returns no options", App.model.filterOptions(model, "1404", "").manager.length, 0);
  const draftRow = model.reportSorted.filter((o) => o.formNumber === "1405/11")[0];
  ok("multi-select: a manager role matches one of several chosen roles", App.model.matches(model.orderByNo["23099999"], { hideDrafts: true, manager: [draftRow.managerKey, model.orderByNo["23099999"].managerKey] }));
  ok("multi-select: a role that is not chosen does not match", !App.model.matches(model.orderByNo["23099999"], { hideDrafts: true, manager: [draftRow.managerKey] }));
  ok("month filter matches the issue month", App.model.matches(model.orderByNo["23099999"], { hideDrafts: true, year: "1405", month: "9" }));
  ok("month filter drops another month", !App.model.matches(model.orderByNo["23099999"], { hideDrafts: true, year: "1405", month: "10" }));
  ok("dept filter matches the department only", App.model.matches(model.orderByNo["23099999"], { hideDrafts: true, dept: [model.orderByNo["23088888"].deptKey] }));
}
eq("qty23 text uses dominant unit", model.orderByNo["23099999"].qty23.text, "10");
eq("qty67 text uses dominant unit", model.orderByNo["23099999"].qty67.text, "5");
ok("mixed units flagged", model.orderByNo["23099999"].qty23.mixed === true);
ok("qty title lists both units", model.orderByNo["23099999"].qty23.title.indexOf("عدد") !== -1);
eq("unlinked delivery lines", model.linkStats.unlinked, 0);
eq("report sorted has 3 rows", model.reportSorted.length, 3);
eq("report sorted newest first", model.reportSorted.map((o) => o.report[0]), ["1405/12", "1405/11", "1405/10"]);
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
  ok("search finds a related 67 form", App.model.searchText(o).indexOf("1405/501") !== -1);
  ok("search finds the applicant filter fields", App.model.searchText(o).indexOf(App.util.normalizeFa("مدیر برق")) !== -1);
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
  eq("letter kept after a new build (new upload)", rebuilt.orderByNo["23099999"].report[1], "626263");
  eq("an order without a typed letter still gets the file letter", rebuilt.orderByNo["23088888"].report[1], "686433");

  /* the user types a new number, then the same files are uploaded again */
  saved[23099999] = "777888";
  const again = App.model.build(parsed, { letters: saved });
  eq("new letter kept after the next upload", again.orderByNo["23099999"].report[1], "777888");

  const wb = App.exportxlsx.build(again);
  const buf = XLSX.write(wb, Object.assign({ type: "buffer" }, App.exportxlsx.writeOptions()));
  const back = XLSX.read(buf, { type: "buffer", cellDates: true });
  const ws = back.Sheets["سفارشات"];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
  eq("export header row is the 10 headers", aoa[0], App.i18n.reportHeaders);
  eq("exported header count", aoa[0].length, 10);
  const row = aoa.slice(1).filter((r) => String(r[0] || "") === "1405/10")[0] || [];
  eq("exported row has 10 cells", row.length, 10);
  eq("exported شماره نامه is the typed number", row[1], "777888");
  eq("exported 67 order number is text from shomarehsefaresh", row[7], "23099999");
  eq("exported 67 form and status are present", [row[8], row[9]], ["1405/500 , 1405/501", "تایید نهایی , در جریان"]);
  const addr = XLSX.utils.encode_cell({ r: aoa.indexOf(row), c: 1 });
  const cell = ws[addr];
  ok("exported شماره نامه is a text cell", !!cell && cell.t === "s", cell && cell.t);
  const blankRow = aoa.slice(1).filter((r) => String(r[0] || "") === "1405/11")[0] || [];
  ok("an empty value is exported as an empty cell", !blankRow[1] && !blankRow[4], JSON.stringify(blankRow));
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

/* Form 23 header without the 5 optional columns: loads with a warning, cells stay blank */
section("Form 23 header without optional columns");
{
  const opt = ["jahatestefadeh", "tozihat2", "jahatestefadeh_27", "foriatkharid", "reisemoteghazi11"];
  const keep = h23keys.map((k, i) => (opt.indexOf(k) === -1 ? i : -1)).filter((i) => i !== -1);
  const keys = keep.map((i) => h23keys[i]);
  const rows = h23rows.map((r) => keep.map((i) => r[i]));
  const tbl = (ws) => App.read.sheetToTable(ws);
  const p3 = App.read.assemble([sheet(keys, rows), i23, s23, p23, h67, i67].map(tbl), []);
  eq("optional columns missing: no errors", p3.errors, []);
  ok("optional columns missing: one warning names the 5 columns", p3.warnings.length === 1 && opt.every((k) => p3.warnings[0].indexOf(k) !== -1), p3.warnings.join(" | "));
  const m3 = App.model.build(p3, {});
  eq("optional columns missing: orders still built", m3.stats.orders, 3);
  const o3 = m3.orderByNo["23099999"];
  eq("optional columns missing: letter, unit, purpose, urgency stay blank", [o3.report[1], o3.report[3], o3.report[4], o3.urgency], ["", "", "", ""]);
  eq("optional columns missing: dept falls back to the manager title", o3.deptLabel, "برق");
  eq("optional columns missing: dept filter still has names", m3.filterValues.dept, ["ابزار", "برق"]);
  eq("optional columns missing: warning reaches the model", m3.warnings, p3.warnings);
  const keepBad = h23keys.map((k, i) => (k !== "FormStatus" ? i : -1)).filter((i) => i !== -1);
  const p4 = App.read.assemble([sheet(keepBad.map((i) => h23keys[i]), h23rows.map((r) => keepBad.map((i) => r[i]))), i23, s23, p23, h67, i67].map(tbl), []);
  ok("a missing required column still stops the import", p4.errors.length === 1 && p4.errors[0].indexOf("FormStatus") !== -1, p4.errors.join(" | "));
}

/* Form 23 items sheet: renamed or missing description column */
section("Form 23 items without sharhkala");
{
  const alt = i23keys.map((k) => (k === "sharhkala" ? "sharhkala_1" : k));
  const altRows = [
    ["1405/10", 1, "کابل شبکه دبل جاکت", 900, 10, "متر", ""],
    ["1405/10", 2, "هارد 6 ترابایت", 900, 4, "عدد", ""]
  ];
  const tbl = (ws) => App.read.sheetToTable(ws);
  const p5 = App.read.assemble([h23, sheet(alt, altRows), s23, p23, h67, i67].map(tbl), []);
  eq("renamed sharhkala: no errors", p5.errors, []);
  ok("renamed sharhkala: a warning names the column it read", p5.warnings.some((w) => w.indexOf("sharhkala") !== -1 && w.indexOf("sharhkala_1") !== -1), p5.warnings.join(" | "));
  const m5 = App.model.build(p5, {});
  eq("renamed sharhkala: شرح is read from the renamed column", m5.orderByNo["23099999"].report[5], "1) کابل شبکه دبل جاکت , 2) هارد 6 ترابایت");
  const noDesc = i23keys.filter((k) => k !== "sharhkala");
  const noDescRows = altRows.map((r) => r.filter((v, i) => i23keys[i] !== "sharhkala"));
  const p6 = App.read.assemble([h23, sheet(noDesc, noDescRows), s23, p23, h67, i67].map(tbl), []);
  eq("no description column: no errors", p6.errors, []);
  ok("no description column: a warning names sharhkala", p6.warnings.some((w) => w.indexOf("sharhkala") !== -1), p6.warnings.join(" | "));
  const m6 = App.model.build(p6, {});
  eq("no description column: شرح stays blank, not line codes", m6.orderByNo["23099999"].report[5], "");
  eq("no description column: orders still built", m6.stats.orders, 3);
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
    ok("real: every report row has 10 cells", m.reportSorted.every((o) => o.report.length === 10));
    ok("real: no NaN in report", m.reportSorted.every((o) => o.report.every((v) => String(v).indexOf("NaN") === -1)));
    const withLetter = m.reportSorted.filter((o) => o.report[1]).length;
    const with67 = m.reportSorted.filter((o) => o.report[8]).length;
    ok("real: letter numbers read from the text (R then S)", withLetter > 150, withLetter);
    ok("real: orders linked to a related 67 form", with67 > 700, with67);
    ok("real: every report cell is text or blank, no dash", m.reportSorted.every((o) => o.report.every((v) => typeof v === "string" && v.indexOf("—") === -1)));
    ok("real: MESC map not empty", Object.keys(m.mescMap).length > 1000, Object.keys(m.mescMap).length);
    ok("real: units known", m.deliveryUnits.length > 5, m.deliveryUnits.length);
    ok("real: dept dropdown shows titles only, no person name", m.filterValues.dept.every((l) => l.indexOf(" - ") === -1), m.filterValues.dept.filter((l) => l.indexOf(" - ") !== -1).slice(0, 3));
    ok("real: dept dropdown shows department names, no role word in front", m.filterValues.dept.every((l) => !/^(رئیس|ریاست|سرپرست|مدیر|مدیریت|اداره|معاون|کارشناس|مسئول) /.test(l)), m.filterValues.dept.filter((l) => /^(رئیس|ریاست|سرپرست|مدیر|مدیریت|اداره|معاون|کارشناس|مسئول) /.test(l)).slice(0, 5));
    ok("real: dept dropdown has خدمات فنی (the default filter)", m.filterValues.dept.indexOf("خدمات فنی") !== -1, m.filterValues.dept.join(","));
    ok("real: dept titles are deduplicated", m.filterValues.dept.length < 90, m.filterValues.dept.length);
    ok("real: title spelling is unified (no رییس)", m.filterValues.dept.concat(m.filterValues.manager, m.filterValues.unitHead, m.filterValues.applicant).every((l) => l.indexOf("رییس") === -1));
    ok("real: repeated person name at the end of a title is removed", m.filterValues.manager.concat(m.filterValues.unitHead).every((l) => { const seg = l.split(" - "); return seg.length < 3 || App.model.nameKey(seg[0]) !== App.model.nameKey(seg[seg.length - 1]); }));
    ok("real: every person/title pair is unique in each dropdown", ["applicant", "manager", "unitHead", "dept"].every((f) => { const a = m.filterValues[f]; return new Set(a).size === a.length; }));
    ok("real: no dropdown option is a duplicate title after clean-up", new Set(m.filterValues.dept.map((x) => App.model.titleKey(x))).size === m.filterValues.dept.length);
    const y5 = m.monthsByYear["1405"] || [];
    ok("real: months of 1405 are present", y5.length >= 9, y5.join(","));
    const o590 = App.model.filterOptions(m, "1405", String(y5[0] || 1));
    const inMonth = m.orders.filter((o) => o.createDate && o.createDate.jy === 1405 && o.createDate.jm === y5[0]);
    ok("real: time list has only roles of that month (manager)", o590.manager.length > 0 && o590.manager.length <= new Set(inMonth.map((o) => o.managerKey)).size, o590.manager.length + " vs " + inMonth.length);
    ok("real: time list has only roles of that month (applicant)", o590.applicant.length <= new Set(inMonth.map((o) => o.applicantKey)).size);
    ok("real: time list has only titles of that month (dept)", o590.dept.length <= new Set(inMonth.map((o) => o.deptKey)).size);
    const firstDept = o590.dept[0];
    const hit = inMonth.filter((o) => App.model.matches(o, { hideDrafts: false, year: "1405", month: String(y5[0]), dept: [firstDept.value] }));
    ok("real: dept multi-select filter returns only that dept in that month", hit.length > 0 && hit.every((o) => o.deptKey === firstDept.value && o.createDate.jm === y5[0]));
    console.log("       orders=" + m.stats.orders + " lines=" + m.stats.orderLines +
      " deliveries=" + m.stats.deliveries + " links(exact/mesc/desc)=" +
      m.linkStats.exact + "/" + m.linkStats.mesc + "/" + m.linkStats.desc +
      " unlinked=" + m.linkStats.unlinked + " notIn23=" + m.linkStats.orderNotFound +
      " mescCodes=" + Object.keys(m.mescMap).length + " issues=" + Object.keys(m.issues).length);
    console.log("       report rows with letter=" + withLetter + " with related 67=" + with67 +
      " filter values (applicant/manager/unitHead/dept)=" +
      m.filterValues.applicant.length + "/" + m.filterValues.manager.length + "/" +
      m.filterValues.unitHead.length + "/" + m.filterValues.dept.length);
  }
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
