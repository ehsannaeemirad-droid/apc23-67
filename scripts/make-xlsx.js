#!/usr/bin/env node
/* Build the Excel report on this computer, from the two exports, without the browser.
 * Run: node scripts/make-xlsx.js
 *      node scripts/make-xlsx.js path/to/23.xlsx path/to/67.xlsx
 * The output file is git-ignored (*.xlsx) and stays on this machine. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const XLSX = require(path.join(root, "vendor", "xlsx.full.min.js"));
global.XLSX = XLSX;

for (const f of ["i18n.fa.js", "util.js", "jalali.js", "dates.js", "schema.js",
  "read.js", "model.js", "exportxlsx.js"]) {
  const code = fs.readFileSync(path.join(root, "js", f), "utf8");
  vm.runInThisContext(code, { filename: f });
}

const App = global.App;

function pickFiles(argv) {
  if (argv.length >= 2) return argv.slice(0, 2);
  const dir = path.join(root, "private-data");
  const all = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => /\.xlsx$/i.test(f)).map((f) => path.join(dir, f))
    : [];
  const f23 = all.filter((f) => /(^|[^0-9])23([^0-9]|$)|form ?23/i.test(path.basename(f)));
  const f67 = all.filter((f) => /(^|[^0-9])67([^0-9]|$)|form ?67/i.test(path.basename(f)));
  if (!f23.length || !f67.length) {
    console.error("دو فایل اکسل پیدا نشد. مسیر فایل‌ها را بدهید:");
    console.error("  node scripts/make-xlsx.js <فرم ۲۳.xlsx> <فرم ۶۷.xlsx>");
    process.exit(1);
  }
  return [f23[0], f67[0]];
}

const files = pickFiles(process.argv.slice(2));

const tables = [];
files.forEach((p) => {
  const wb = XLSX.read(fs.readFileSync(p), { type: "buffer", cellDates: false });
  wb.SheetNames.forEach((n) => {
    const t = App.read.sheetToTable(wb.Sheets[n]);
    t.name = n;
    t.file = path.basename(p);
    tables.push(t);
  });
});

const parsed = App.read.assemble(tables, files.map((p) => ({ name: path.basename(p), sheets: [] })));
if (parsed.errors && parsed.errors.length) {
  parsed.errors.forEach((e) => console.error("خطای خواندن: " + (e.message || e)));
  process.exit(1);
}

const model = App.model.build(parsed, {});
const wb = App.exportxlsx.build(model);

const now = App.dates.todayJalali();
const p2 = (n) => (n < 10 ? "0" : "") + n;
const out = path.join(root, "گزارش-سفارشات-" + now.jy + "-" + p2(now.jm) + "-" + p2(now.jd) + ".xlsx");
const browserName = App.exportxlsx.fileName(); /* the name the page gives the same file */
/* same write options as the browser button, so the two files cannot drift apart */
const opts = Object.assign({ type: "buffer" }, App.exportxlsx.writeOptions());
const buf = XLSX.write(wb, opts);
fs.writeFileSync(out, buf);

console.log("فایل ساخته شد: " + path.basename(out));
console.log("  سفارش‌ها: " + model.stats.orders +
  " · سطرهای سفارش: " + model.stats.orderLines +
  " · فرم ۶۷: " + model.stats.deliveries +
  " · سطرهای تحویل: " + model.stats.deliveryLines);
console.log("  شیت‌ها: " + wb.SheetNames.join(" , "));
