/* Small helpers: Persian normalization, numbers, text, ids. Browser + Node safe. */
var App = App || {};

App.util = (function () {
  "use strict";

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  /** Convert Persian and Arabic-Indic digits to ASCII digits. */
  function asciiDigits(s) {
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0x06f0 && c <= 0x06f9) out += String.fromCharCode(48 + (c - 0x06f0));
      else if (c >= 0x0660 && c <= 0x0669) out += String.fromCharCode(48 + (c - 0x0660));
      else out += s[i];
    }
    return out;
  }

  /** Persian digits for display. */
  function faDigits(s) {
    s = String(s);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 48 && c <= 57) out += FA_DIGITS[c - 48];
      else out += s[i];
    }
    return out;
  }

  /** Normalize for matching and search. Never for display. */
  function normalizeFa(v) {
    if (v === null || v === undefined) return "";
    var s = typeof v === "string" ? v : String(v);
    s = asciiDigits(s);
    s = s.replace(/\u064a/g, "\u06cc") // ي -> ی
         .replace(/\u0643/g, "\u06a9") // ك -> ک
         .replace(/\u0629/g, "\u0647") // ة -> ه
         .replace(/\u06c0/g, "\u0647") // ۀ -> ه
         .replace(/[\u200c\u200d\u200e\u200f\u0640]/g, "") // ZWNJ, marks, tatweel
         .replace(/[\u064b-\u0652]/g, "") // harakat
         .replace(/\s+/g, " ")
         .trim()
         .toLowerCase();
    return s;
  }

  function digitsOnly(v) {
    if (v === null || v === undefined) return "";
    var s = asciiDigits(String(v));
    return s.replace(/[^0-9]/g, "");
  }

  /** Parse a number that may contain Persian digits, comma or ٫ separators. */
  function parseNum(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    var s = asciiDigits(String(v)).replace(/\u066b/g, ".").replace(/,/g, "").replace(/\s/g, "").trim();
    if (!s) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  /** Text of a raw cell; numbers are printed without exponent notation. */
  function cellText(v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") {
      if (!isFinite(v)) return "";
      if (Number.isInteger(v) && Math.abs(v) < 1e21) return String(v);
      return String(v);
    }
    if (v instanceof Date) return App.dates.isoOf(v);
    return String(v).replace(/\u00a0/g, " ").trim();
  }

  function truncate(s, n) {
    s = String(s || "");
    return s.length > n ? s.slice(0, n - 1).trim() + " …" : s;
  }

  function escapeHtml(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uniq(arr) {
    var seen = {};
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var k = String(arr[i]);
      if (arr[i] !== null && arr[i] !== undefined && arr[i] !== "" && !seen[k]) {
        seen[k] = 1;
        out.push(arr[i]);
      }
    }
    return out;
  }

  function sum(arr) {
    var t = 0;
    for (var i = 0; i < arr.length; i++) t += arr[i] || 0;
    return t;
  }

  /** Token set of a description, used for fuzzy line matching. */
  var STOP = { "به": 1, "از": 1, "برای": 1, "جهت": 1, "با": 1, "و": 1, "در": 1, "این": 1, "یک": 1, "عدد": 1 };
  function tokens(s) {
    var out = {};
    var parts = normalizeFa(s).split(/[^0-9a-z\u0600-\u06ff]+/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.length < 2 || STOP[p]) continue;
      out[p] = 1;
    }
    return out;
  }

  /** Jaccard-like overlap: shared tokens / smaller token set. 0..1 */
  function similarity(a, b) {
    var ta = tokens(a), tb = tokens(b);
    var ka = Object.keys(ta), kb = Object.keys(tb);
    if (!ka.length || !kb.length) return 0;
    var shared = 0;
    for (var i = 0; i < ka.length; i++) if (tb[ka[i]]) shared++;
    return shared / Math.min(ka.length, kb.length);
  }

  /** Thousands grouping. The separator must NOT contain a direction mark:
   *  a mark inside the digits splits the number into two runs and RTL then
   *  shows "1,500" as "500,1". Digits and commas stay one left-to-right run. */
  function fmtNum(n) {
    if (n === null || n === undefined || !isFinite(n)) return "";
    var r = Math.round(n * 100) / 100;
    var s = String(r);
    var neg = s.charAt(0) === "-";
    if (neg) s = s.slice(1);
    var parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "\u200e-" : "") + parts.join(".");
  }

  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return (Math.round(n * 10) / 10) + "٪";
  }

  return {
    asciiDigits: asciiDigits,
    faDigits: faDigits,
    normalizeFa: normalizeFa,
    digitsOnly: digitsOnly,
    parseNum: parseNum,
    cellText: cellText,
    truncate: truncate,
    escapeHtml: escapeHtml,
    uniq: uniq,
    sum: sum,
    tokens: tokens,
    similarity: similarity,
    fmtNum: fmtNum,
    pct: pct,
    FA_DIGITS: FA_DIGITS,
    AR_DIGITS: AR_DIGITS
  };
})();
