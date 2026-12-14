/* Build the downloadable workbook: the fixed 17-column «سفارشات» sheet plus detail sheets.
 * Cell types matter: day columns that have a Gregorian date are real date cells with
 * a date number format, quantity columns are numbers with a thousands format, and
 * every sheet opens right-to-left. Jalali dates stay text on purpose: Excel has no
 * Jalali calendar, so a serial number would show the wrong day. */
var App = App || {};

App.exportxlsx = (function () {
  "use strict";

  var DATE_FMT = "yyyy-mm-dd";
  var NUM_FMT = "#,##0";

  /* "" -> null, so a blank cell is left out of the sheet instead of written as empty text */
  function blank(v) {
    if (v === null || v === undefined) return null;
    var s = String(v);
    return s === "" ? null : s;
  }

  function numCell(v) {
    if (v === null || v === undefined || v === "") return null;
    /* the page puts direction marks around negative numbers for display: drop them here */
    var t = String(v).replace(/[\u200e\u200f\u061c\u202a-\u202e]/g, "").replace(/,/g, "");
    return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : blank(v);
  }

  /* order date object {jy,jm,jd,gy,gm,gd} -> real date cell (UTC midnight, no time zone drift) */
  function dateCell(d) {
    if (!d || !d.gy || !d.gm || !d.gd) return null;
    return new Date(Date.UTC(d.gy, d.gm - 1, d.gd));
  }

  /**
   * aoa: rows of already-typed values (string, number, Date, null)
   * spec: { num: [column indexes], date: [column indexes] }
   */
  function appendSheet(wb, name, aoa, widths, spec) {
    var ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
    if (widths) ws["!cols"] = widths.map(function (w) { return { wch: w }; });
    var range = XLSX.utils.decode_range(ws["!ref"] || "A1");
    for (var r = 1; r <= range.e.r; r++) {
      for (var c = 0; c <= range.e.c; c++) {
        var addr = XLSX.utils.encode_cell({ r: r, c: c });
        var cell = ws[addr];
        if (!cell || cell.v === null || cell.v === undefined || cell.v === "") { delete ws[addr]; continue; }
        if (spec.date && spec.date.indexOf(c) !== -1) cell.z = DATE_FMT;
        else if (spec.num && spec.num.indexOf(c) !== -1 && typeof cell.v === "number") cell.z = NUM_FMT;
      }
    }
    XLSX.utils.book_append_sheet(wb, ws, name);
  }

  function build(model, opts) {
    opts = opts || {};
    var rows = opts.rows || model.reportSorted;

    /* ---- orders: the fixed 17 columns ---- */
    var aoa = [App.i18n.reportHeaders.slice()];
    for (var i = 0; i < rows.length; i++) {
      var o = rows[i];
      var line = o.report.map(blank);
      line[8] = numCell(o.report[8]);
      line[9] = numCell(o.report[9]);
      line[15] = dateCell(o.acceptDate); /* Gregorian final-approval date as a real date */
      line[16] = i + 1;
      aoa.push(line);
    }

    var wb = XLSX.utils.book_new();
    /* right-to-left for the whole workbook; <sheetView rightToLeft="1"/> on each sheet */
    wb.Workbook = { Views: [{ RTL: true }] };

    appendSheet(wb, "سفارشات", aoa,
      [16, 22, 14, 22, 18, 40, 12, 14, 12, 12, 20, 40, 40, 18, 14, 14, 6],
      { num: [8, 9, 16], date: [15] });

    /* ---- order lines ---- */
    var bl = [["شماره فرم", "شماره سفارش", "سطر", "شرح کالا", "مقدار سفارش", "واحد", "MESC",
      "MESC موقت سیستمی", "تحویل‌شده", "در جریان", "باقی‌مانده", "وضعیت سطر", "خدمات", "تاریخ نیاز"]];
    model.orderLines.forEach(function (l) {
      bl.push([
        blank(l.order.formNumber),
        blank(l.order.orderNo ? l.order.source + "-" + l.order.orderNo : ""),
        numCell(l.lineNo),
        blank(l.desc),
        numCell(l.qty),
        blank(l.unit),
        blank(l.mesc),
        blank(l.mescIsPseudo ? "بله" : ""),
        numCell(l.delivered || 0),
        numCell(l.inProgress || 0),
        numCell(l.remaining),
        blank(App.i18n.state[l.state] || l.state),
        blank(l.isService ? "بله" : ""),
        blank(l.order.needDate ? App.dates.jalaliStr(l.order.needDate) : "")
      ]);
    });
    appendSheet(wb, "ردیف‌های سفارش", bl,
      [12, 16, 6, 46, 10, 10, 18, 14, 10, 10, 10, 14, 8, 12],
      { num: [2, 4, 8, 9, 10] });

    /* ---- delivery lines ---- */
    var bd = [["شماره فرم ۶۷", "وضعیت", "تاریخ تایید", "واحد تحویل گیرنده", "سطر", "شرح",
      "مقدار", "واحد", "MESC", "شماره سفارش", "شماره فرم ۲۳", "اتصال"]];
    model.deliveryLines.forEach(function (d) {
      var dt = d.delivery.acceptDate || d.delivery.applyDate;
      bd.push([
        blank(d.formNumber), blank(d.delivery.status), blank(dt ? App.dates.jalaliStr(dt) : ""),
        blank(d.delivery.unit), numCell(d.lineNo), blank(d.desc), numCell(d.qty), blank(d.unit),
        blank(d.mesc), blank(d.orderNo), blank(d.orderLine ? d.orderLine.order.formNumber : ""),
        blank(d.confidence)
      ]);
    });
    appendSheet(wb, "ردیف‌های تحویل", bd,
      [12, 12, 12, 20, 6, 46, 10, 10, 18, 16, 12, 10],
      { num: [4, 6] });

    /* ---- data quality ---- */
    var bq = [["کد", "توضیح", "شدت", "تعداد", "نمونه"]];
    Object.keys(model.issues).forEach(function (code) {
      var it = model.issues[code];
      bq.push([it.code, App.i18n.issues[it.code] || it.code, it.severity, it.count, it.samples.join(" , ")]);
    });
    appendSheet(wb, "سلامت داده", bq, [26, 50, 8, 10, 40], { num: [3] });

    return wb;
  }

  function writeOptions() {
    /* keep date cells as dates with their format when the file is written */
    return { bookType: "xlsx", compression: true, cellDates: true };
  }

  function fileName() {
    var now = App.dates.todayJalali();
    return "سفارشات-" + now.jy + "-" + (now.jm < 10 ? "0" : "") + now.jm + "-" + (now.jd < 10 ? "0" : "") + now.jd + ".xlsx";
  }

  function download(model, opts) {
    var wb = build(model, opts);
    var name = fileName();
    XLSX.writeFile(wb, name, writeOptions());
    return name;
  }

  return { build: build, download: download, fileName: fileName, writeOptions: writeOptions };
})();
