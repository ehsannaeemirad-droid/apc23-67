/* Date parsing and formatting. Canonical form: {jy,jm,jd} Jalali + {gy,gm,gd} Gregorian + iso string. */
var App = App || {};

App.dates = (function () {
  "use strict";
  var U = App.util;

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /** '1405/09/14 09:08:00' or '1405/9/14' -> {jy,jm,jd,hh,mi,ss} */
  function parseJalali(v) {
    if (v === null || v === undefined || v === "") return null;
    var s = U.asciiDigits(String(v)).trim();
    var m = s.match(/^(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (!m) return null;
    var o = {
      jy: +m[1], jm: +m[2], jd: +m[3],
      hh: m[4] ? +m[4] : 0, mi: m[5] ? +m[5] : 0, ss: m[6] ? +m[6] : 0
    };
    if (o.jm < 1 || o.jm > 12 || o.jd < 1 || o.jd > 31) return null;
    if (o.jy < 1300 || o.jy > 1500) return null;
    o.jdn = App.jalali.j2d(o.jy, o.jm, o.jd);
    o.hasTime = !!m[4];
    return o;
  }

  /** '12/5/2026 9:08' (month first, as the export writes it) -> parts */
  function parseGregText(v) {
    if (v === null || v === undefined || v === "") return null;
    var s = U.asciiDigits(String(v)).trim();
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{1,2}))?/);
    if (!m) return null;
    return { gy: +m[3], gm: +m[1], gd: +m[2], hh: m[4] ? +m[4] : 0, mi: m[5] ? +m[5] : 0 };
  }

  /** Any cell -> canonical date object or null. Numeric cell = Excel serial. */
  function fromCell(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") {
      if (v < 1 || v > 80000) return null;
      var p = App.jalali.fromExcelSerial(v);
      var j = App.jalali.toJalali(p.gy, p.gm, p.gd);
      return {
        jy: j.jy, jm: j.jm, jd: j.jd,
        gy: p.gy, gm: p.gm, gd: p.gd,
        hh: p.hh, mi: p.mi, ss: p.ss,
        jdn: App.jalali.j2d(j.jy, j.jm, j.jd)
      };
    }
    var j2 = parseJalali(v);
    if (j2) {
      var g = App.jalali.toGregorian(j2.jy, j2.jm, j2.jd);
      j2.gy = g.gy; j2.gm = g.gm; j2.gd = g.gd;
      return j2;
    }
    var g2 = parseGregText(v);
    if (g2) {
      var jj = App.jalali.toJalali(g2.gy, g2.gm, g2.gd);
      return {
        jy: jj.jy, jm: jj.jm, jd: jj.jd,
        gy: g2.gy, gm: g2.gm, gd: g2.gd,
        hh: g2.hh, mi: g2.mi, ss: 0,
        jdn: App.jalali.j2d(jj.jy, jj.jm, jj.jd)
      };
    }
    return null;
  }

  function jalaliStr(d) {
    if (!d || !d.jy) return "";
    return d.jy + "/" + pad2(d.jm) + "/" + pad2(d.jd);
  }

  function gregStr(d) {
    if (!d || !d.gy) return "";
    return d.gy + "-" + pad2(d.gm) + "-" + pad2(d.gd);
  }

  function isoOf(dt) {
    return dt.getFullYear() + "-" + pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate());
  }

  function todayJalali() {
    var now = new Date();
    var j = App.jalali.toJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return {
      jy: j.jy, jm: j.jm, jd: j.jd,
      gy: now.getFullYear(), gm: now.getMonth() + 1, gd: now.getDate(),
      jdn: App.jalali.j2d(j.jy, j.jm, j.jd)
    };
  }

  /** Jalali month map for charts: {key:'1405/09', label:'1405/۹'} */
  function monthKey(d) {
    if (!d || !d.jy) return null;
    return d.jy + "/" + pad2(d.jm);
  }

  function isPlaceholder(d, list) {
    if (!d) return false;
    var s = jalaliStr(d);
    for (var i = 0; i < list.length; i++) if (list[i] === s) return true;
    return false;
  }

  function diffDays(aJdn, bJdn) { return Math.round(aJdn - bJdn); }

  return {
    parseJalali: parseJalali,
    parseGregText: parseGregText,
    fromCell: fromCell,
    jalaliStr: jalaliStr,
    gregStr: gregStr,
    isoOf: isoOf,
    todayJalali: todayJalali,
    monthKey: monthKey,
    isPlaceholder: isPlaceholder,
    diffDays: diffDays
  };
})();
