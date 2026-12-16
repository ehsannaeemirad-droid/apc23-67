/* Read dropped workbooks and identify the six sheets by signature. No network, no server. */
var App = App || {};

App.read = (function () {
  "use strict";
  var U = App.util;

  function fileToBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(new Uint8Array(fr.result)); };
      fr.onerror = function () { reject(new Error("خواندن فایل ممکن نشد: " + file.name)); };
      fr.readAsArrayBuffer(file);
    });
  }

  /** Worksheet -> {keys, rows:[{key:rawValue}], startRow} */
  function sheetToTable(ws) {
    var aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    if (!aoa.length) return { keys: [], rows: [], startRow: 1 };
    var keys = (aoa[0] || []).map(function (c) { return U.cellText(c); });
    var keySet = {};
    for (var i = 0; i < keys.length; i++) if (keys[i] && keySet[keys[i]] === undefined) keySet[keys[i]] = i;

    /* A renamed column of a newer export: read it as the canonical key and note it.
       Only keys that belong to this form are aliased, never a key of the other form. */
    var aliases = (App.schema && App.schema.aliases) || {};
    var aliasInfo = [];
    var shape = null;
    if (keys.indexOf("bargdarkhastavaliyeh") !== -1 || keys.indexOf("koamaliati") !== -1 ||
        keys.indexOf("shoreserial1") !== -1 || keys.indexOf("modatzamankharid") !== -1) shape = "f23";
    else if (keys.indexOf("SHOMARESERIYAl") !== -1 || keys.indexOf("ITEMDESCRIPTION") !== -1) shape = "f67";
    var allowed = {};
    if (shape && App.schema.required && App.schema.optional) {
      ["header", "items", "serial", "purchase"].forEach(function (role) {
        ((App.schema.required[shape + "." + role] || []).concat(App.schema.optional[shape + "." + role] || []))
          .forEach(function (k) { allowed[k] = 1; });
      });
    }
    for (var canon in aliases) {
      if (!allowed[canon] || keySet[canon] !== undefined) continue;
      var pats = aliases[canon];
      for (var pi = 0; pi < pats.length; pi++) {
        var found = -1;
        for (var ki = 0; ki < keys.length; ki++) {
          if (keys[ki] && pats[pi].test(keys[ki])) { found = ki; break; }
        }
        if (found !== -1) {
          keySet[canon] = found;
          keys.push(canon);
          aliasInfo.push({ key: canon, from: keys[found] });
          break;
        }
      }
    }

    /* Data normally starts at row 3 (row 1 keys, row 2 Persian labels).
       Tolerate an export without the label row: A2 looks like a form number. */
    var start = 2;
    var a2 = aoa[1] ? U.cellText(aoa[1][0]) : "";
    if (/^\d{4}\s*\/\s*\d+$/.test(U.asciiDigits(a2))) start = 1;

    var rows = [];
    for (var r = start; r < aoa.length; r++) {
      var row = aoa[r];
      if (!row) continue;
      var obj = {};
      var any = false;
      for (var k in keySet) {
        var v = row[keySet[k]];
        obj[k] = v === undefined ? null : v;
        if (v !== null && v !== "" && v !== undefined) any = true;
      }
      if (any) rows.push(obj);
    }
    return { keys: keys, rows: rows, startRow: start + 1, aliases: aliasInfo };
  }

  function missingKeys(table, keys) {
    var set = {};
    for (var i = 0; i < table.keys.length; i++) if (table.keys[i]) set[table.keys[i]] = 1;
    var missing = [];
    for (var j = 0; j < keys.length; j++) if (!set[keys[j]]) missing.push(keys[j]);
    return missing;
  }

  /** Assign the collected tables to form sheets, then check the required keys. */
  function assemble(tables, fileInfo) {
    var out = {
      f23: { header: null, items: null, serial: null, purchase: null },
      f67: { header: null, items: null },
      fileInfo: fileInfo || [],
      errors: [],
      warnings: []
    };

    tables.forEach(function (t) {
      var matched = false;
      App.schema.signatures.f23.forEach(function (s) {
        if (t.keys.indexOf(s.sig) !== -1 && !out.f23[s.role]) {
          t.form = "f23"; t.role = s.role;
          out.f23[s.role] = t;
          matched = true;
        }
      });
      App.schema.signatures.f67.forEach(function (s) {
        if (t.keys.indexOf(s.sig) !== -1 && !out.f67[s.role]) {
          t.form = "f67"; t.role = s.role;
          out.f67[s.role] = t;
          matched = true;
        }
      });
      if (t.aliases && t.aliases.length) {
        out.warnings.push("شیت «" + (t.name || "?") + "» این ستون‌ها را با نام دیگری خواند: " +
          t.aliases.map(function (a) { return a.key + " ← " + a.from; }).join(", "));
      }
      if (!matched) {
        out.warnings.push("شیت «" + t.name + "» با هیچ فرمی شناسایی نشد و نادیده گرفته شد.");
      }
    });

    [["f23", "header", "فرم ۲۳ / سرصفحه"], ["f23", "items", "فرم ۲۳ / اقلام"],
     ["f23", "serial", "فرم ۲۳ / سریال درخواست"], ["f23", "purchase", "فرم ۲۳ / اجرای خرید"],
     ["f67", "header", "فرم ۶۷ / سرصفحه"], ["f67", "items", "فرم ۶۷ / اقلام"]].forEach(function (p) {
      var shape = p[0], role = p[1], label = p[2];
      var table = out[shape][role];
      if (!table) { out.errors.push("شیت " + label + " پیدا نشد."); return; }
      var missing = missingKeys(table, App.schema.required[shape + "." + role] || []);
      if (missing.length) {
        out.errors.push("شیت «" + table.name + "» (" + label + ") این ستون‌ها را ندارد: " + missing.join(", "));
      }
      var optional = (App.schema.optional && App.schema.optional[shape + "." + role]) || [];
      if (optional.length) {
        var missOpt = missingKeys(table, optional);
        if (missOpt.length) {
          out.warnings.push("شیت «" + (table.name || "?") + "» (" + label + ") این ستون‌های اختیاری را ندارد و خالی در نظر گرفته می‌شود: " + missOpt.join(", "));
        }
      }
    });

    return out;
  }

  /**
   * files -> {f23:{header,items,serial,purchase}, f67:{header,items}, fileInfo, errors, warnings}
   * Identification is per sheet, so both files, any order, or one merged workbook all work.
   */
  async function parseFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    var tables = [];
    var fileInfo = [];
    var errors = [];
    var warnings = [];

    if (!files.length) {
      return { f23: {}, f67: {}, fileInfo: [], errors: ["هیچ فایلی انتخاب نشد."], warnings: [] };
    }

    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
        warnings.push("فایل «" + file.name + "» اکسل نیست و نادیده گرفته شد.");
        continue;
      }
      var buf;
      try {
        buf = await fileToBuffer(file);
      } catch (e) {
        errors.push("خواندن فایل «" + file.name + "» ممکن نشد.");
        continue;
      }
      var wb;
      try {
        wb = XLSX.read(buf, { type: "array", cellDates: false, cellText: false, dense: true });
      } catch (e) {
        errors.push("فایل «" + file.name + "» یک فایل اکسل سالم نیست.");
        continue;
      }
      var info = { name: file.name, sheets: [] };
      for (var s = 0; s < wb.SheetNames.length; s++) {
        var name = wb.SheetNames[s];
        var table;
        try {
          table = sheetToTable(wb.Sheets[name]);
        } catch (e) {
          continue;
        }
        table.name = name;
        table.file = file.name;
        info.sheets.push({ name: name, rows: table.rows.length, cols: table.keys.length });
        tables.push(table);
      }
      fileInfo.push(info);
    }

    var out = assemble(tables, fileInfo);
    out.errors = errors.concat(out.errors);
    out.warnings = warnings.concat(out.warnings);
    return out;
  }

  /** Which form the tables of one file belong to: "f23", "f67", "mixed" or "unknown". */
  function formKind(tables) {
    var has23 = false, has67 = false;
    (tables || []).forEach(function (t) {
      var keys = t.keys || [];
      if (App.schema.signatures.f23.some(function (s) { return keys.indexOf(s.sig) !== -1; })) has23 = true;
      if (App.schema.signatures.f67.some(function (s) { return keys.indexOf(s.sig) !== -1; })) has67 = true;
    });
    if (has23 && has67) return "mixed";
    if (has23) return "f23";
    if (has67) return "f67";
    return "unknown";
  }

  /** Read one chosen file (one upload button = one form). */
  async function parseOne(file) {
    var out = { tables: [], info: null, errors: [], warnings: [], kind: "unknown" };
    if (!file) { out.errors.push("هیچ فایلی انتخاب نشد."); return out; }
    if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
      out.errors.push("فایل «" + file.name + "» اکسل نیست.");
      return out;
    }
    var buf;
    try { buf = await fileToBuffer(file); } catch (e) {
      out.errors.push("خواندن فایل «" + file.name + "» ممکن نشد.");
      return out;
    }
    var wb;
    try {
      wb = XLSX.read(buf, { type: "array", cellDates: false, cellText: false, dense: true });
    } catch (e) {
      out.errors.push("فایل «" + file.name + "» یک فایل اکسل سالم نیست.");
      return out;
    }
    var info = { name: file.name, sheets: [] };
    for (var s = 0; s < wb.SheetNames.length; s++) {
      var name = wb.SheetNames[s];
      var table;
      try { table = sheetToTable(wb.Sheets[name]); } catch (e) { continue; }
      table.name = name;
      table.file = file.name;
      info.sheets.push({ name: name, rows: table.rows.length, cols: table.keys.length });
      out.tables.push(table);
    }
    out.info = info;
    out.kind = formKind(out.tables);
    return out;
  }

  return { parseFiles: parseFiles, parseOne: parseOne, formKind: formKind, sheetToTable: sheetToTable, assemble: assemble, missingKeys: missingKeys };
})();
