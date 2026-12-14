/* Build the downloadable workbook: the fixed 17-column «سفارشات» sheet plus detail sheets. */
var App = App || {};

App.exportxlsx = (function () {
  "use strict";
  var U = App.util;

  function isNumericText(s) {
    return typeof s === "string" && /^-?\d+(\.\d+)?$/.test(s.replace(/,/g, ""));
  }

  function sheetFromAoA(aoa, widths) {
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!views"] = [{ RTL: true }];
    if (widths) ws["!cols"] = widths.map(function (w) { return { wch: w }; });
    return ws;
  }

  function build(model, opts) {
    opts = opts || {};
    var headers = App.i18n.reportHeaders.slice();
    var aoa = [headers];
    var rows = opts.rows || model.reportSorted;

    for (var i = 0; i < rows.length; i++) {
      var o = rows[i];
      var line = o.report.map(function (v) {
        if (v === null || v === undefined) return "";
        return isNumericText(String(v)) ? Number(String(v).replace(/,/g, "")) : String(v);
      });
      line[16] = i + 1;
      aoa.push(line);
    }

    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFromAoA(aoa, [16, 22, 14, 22, 18, 40, 12, 14, 12, 12, 20, 40, 40, 18, 14, 14, 6]), "سفارشات");

    /* order lines */
    var bl = [["شماره فرم", "شماره سفارش", "سطر", "شرح کالا", "مقدار سفارش", "واحد", "MESC",
      "MESC موقت سیستمی", "تحویل‌شده", "در جریان", "باقی‌مانده", "وضعیت سطر", "خدمات", "تاریخ نیاز"]];
    model.orderLines.forEach(function (l) {
      bl.push([
        l.order.formNumber,
        l.order.orderNo ? l.order.source + "-" + l.order.orderNo : "",
        l.lineNo,
        l.desc,
        l.qty === null ? "" : l.qty,
        l.unit,
        l.mesc || "",
        l.mescIsPseudo ? "بله" : "",
        l.delivered || 0,
        l.inProgress || 0,
        l.remaining === null ? "" : l.remaining,
        App.i18n.state[l.state] || l.state,
        l.isService ? "بله" : "",
        l.order.needDate ? App.dates.jalaliStr(l.order.needDate) : ""
      ]);
    });
    XLSX.utils.book_append_sheet(wb, sheetFromAoA(bl, [12, 16, 6, 46, 10, 10, 18, 14, 10, 10, 10, 14, 8, 12]), "ردیف‌های سفارش");

    /* delivery lines */
    var bd = [["شماره فرم ۶۷", "وضعیت", "تاریخ تایید", "واحد تحویل گیرنده", "سطر", "شرح",
      "مقدار", "واحد", "MESC", "شماره سفارش", "شماره فرم ۲۳", "اتصال"]];
    model.deliveryLines.forEach(function (d) {
      var dt = d.delivery.acceptDate || d.delivery.applyDate;
      bd.push([
        d.formNumber, d.delivery.status, dt ? App.dates.jalaliStr(dt) : "", d.delivery.unit,
        d.lineNo === null ? "" : d.lineNo, d.desc, d.qty === null ? "" : d.qty, d.unit, d.mesc || "",
        d.orderNo || "", d.orderLine ? d.orderLine.order.formNumber : "", d.confidence
      ]);
    });
    XLSX.utils.book_append_sheet(wb, sheetFromAoA(bd, [12, 12, 12, 20, 6, 46, 10, 10, 18, 16, 12, 10]), "ردیف‌های تحویل");

    /* data quality */
    var bq = [["کد", "توضیح", "شدت", "تعداد", "نمونه"]];
    Object.keys(model.issues).forEach(function (code) {
      var it = model.issues[code];
      bq.push([it.code, App.i18n.issues[it.code] || it.code, it.severity, it.count, it.samples.join(" , ")]);
    });
    XLSX.utils.book_append_sheet(wb, sheetFromAoA(bq, [26, 50, 8, 10, 40]), "سلامت داده");

    return wb;
  }

  function download(model, opts) {
    var wb = build(model, opts);
    var now = App.dates.todayJalali();
    var name = "سفارشات-" + now.jy + "-" + (now.jm < 10 ? "0" : "") + now.jm + "-" + (now.jd < 10 ? "0" : "") + now.jd + ".xlsx";
    XLSX.writeFile(wb, name, { compression: true });
    return name;
  }

  return { build: build, download: download };
})();
