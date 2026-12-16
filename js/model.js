/* The engine: builds orders, lines, deliveries, links, measures, issues and the report rows.
 * No DOM access here, so the same code runs in the browser and in the Node tests. */
var App = App || {};

App.model = (function () {
  "use strict";
  var U = App.util;
  var D = App.dates;
  var S = App.schema;

  function normUnit(u) {
    var n = U.normalizeFa(u);
    if (!n) return "";
    return S.unitAliases[n] || n;
  }

  function statusKind(raw) {
    var n = U.normalizeFa(raw);
    if (!n) return "unknown";
    var map = {};
    for (var k in S.statusMap) map[U.normalizeFa(k)] = S.statusMap[k];
    if (map[n]) return map[n];
    if (/رد|لغو|ابطال/.test(n)) return "cancelled";
    if (/تایید نهایی/.test(n)) return "final";
    if (/جریان/.test(n)) return "inprogress";
    if (/ثبت/.test(n)) return "submitted";
    if (/پیش نویس/.test(n)) return "draft";
    return "unknown";
  }

  /** 'AD-23014409' or 23014409 -> '23014409'; anything not 8 digits starting 23 -> null */
  function orderNoOf(v) {
    var d = U.digitsOnly(v);
    if (d.length === 8 && d.slice(0, 2) === "23") return d;
    return null;
  }

  /** 12-digit request serial (7-digit center + tail 5 of the order number) -> order number key */
  function tailOf(v) {
    var d = U.digitsOnly(v);
    if (d.length < 5) return null;
    return d.slice(-5);
  }

  /* ---------------- people and titles ---------------- */
  /* Unify Arabic letters, spaces and common spelling variants for display. */
  function cleanText(v) {
    var s = U.cellText(v);
    if (!s) return "";
    s = s.replace(/\u064a/g, "\u06cc").replace(/\u0643/g, "\u06a9").replace(/\u0640/g, "");
    s = s.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    return s;
  }
  function cleanTitle(v) {
    var s = cleanText(v);
    if (!s) return "";
    s = s.replace(/رییس/g, "رئیس");
    s = s.replace(/H\s*\.\s*S\s*\.\s*E/gi, "HSE");
    s = s.replace(/فرآیند/g, "فرایند");
    s = s.replace(/\s*\u200c\s*/g, "\u200c");
    return s.trim();
  }
  /** Spaces and ZWNJ do not make a different title: "ابزار دقیق" == "ابزاردقیق". */
  function titleKey(v) {
    return U.normalizeFa(cleanTitle(v)).replace(/\s+/g, "");
  }
  /** Word order does not make a different person: "خورشیدی بنیامین" == "بنیامین خورشیدی". */
  function nameKey(v) {
    return U.normalizeFa(cleanText(v)).split(" ").filter(Boolean).sort().join(" ");
  }

  /** "Name-Title" -> {name, title}. The FIRST dash separates them, so a dash
   *  inside a title ("رئیس واحد 900-800") stays in the title. A name repeated
   *  at the end of the title ("... - رسولی ایمان") is dropped. A dept field
   *  with no dash is only a title. */
  function splitPerson(raw, isDept) {
    var s = cleanText(raw);
    if (!s) return { name: "", title: "" };
    var name = "", title = "";
    var i = s.indexOf("-");
    if (i > 0) {
      name = cleanText(s.slice(0, i));
      title = cleanTitle(s.slice(i + 1));
    } else {
      var p = s.split("__");
      if (p.length > 1) {
        name = cleanText(p[0]);
        title = cleanTitle(p.slice(1).join(" "));
      } else if (isDept) {
        title = cleanTitle(s);
      } else {
        name = cleanText(s);
      }
    }
    if (title && name) {
      var parts = title.split(/\s+-\s+/);
      if (parts.length > 1) {
        var nk = nameKey(name);
        while (parts.length > 1 && nameKey(parts[parts.length - 1]) === nk) parts.pop();
        title = cleanTitle(parts.join(" - "));
      }
    }
    return { name: name, title: title };
  }
  function parseApplicant(raw) {
    return splitPerson(raw, false);
  }

  /* Department name from a role title: drop the role words at the start
     ("رئیس اداره برق" -> "برق", "سرپرست ریاست تعمیرات مکانیک" -> "تعمیرات مکانیک"). */
  var DEPT_ROLES = ["هماهنگ کننده", "مهندس ارشد", "رئیس", "ریاست", "سرپرست", "مدیر", "مدیریت", "معاون",
    "اداره", "مسئول", "کارشناس", "کاردان", "تکنسین", "انباردار", "متصدی", "فرمانده", "شهردار", "مهندس"];
  /* Similar names that are the same department. Key: normalized name. */
  var DEPT_ALIAS = {
    "عملیات غیر صنعتی و کرافت": "عملیات غیر صنعتی",
    "فرایند": "مهندسی فرایند",
    "مهندس فرایند": "مهندسی فرایند",
    "بهره برداری مجتمع": "بهره برداری",
    "برق مهندسی عمومی": "مهندسی عمومی",
    "توسعه سیستم ها و فناوری اطلاعات": "فناوری اطلاعات",
    "نرم افزار": "فناوری اطلاعات",
    "مجتمع": "شهرداری مجتمع"
  };
  function deptName(title) {
    var s = cleanTitle(title);
    if (!s) return "";
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < DEPT_ROLES.length; i++) {
        var w = DEPT_ROLES[i];
        if (s === w) { s = ""; changed = true; break; }
        if (s.indexOf(w + " ") === 0) { s = s.slice(w.length + 1).trim(); changed = true; }
      }
    }
    if (!s) return cleanTitle(title);
    return DEPT_ALIAS[s] || s;
  }

  /** Keeps one clean display form for every person, title and department. */
  function Registry() {
    this.names = {};
    this.titles = {};
    this.depts = {};
  }
  Registry.prototype.learnName = function (display) {
    if (!display) return;
    var k = nameKey(display);
    var m = this.names[k] || (this.names[k] = {});
    m[display] = (m[display] || 0) + 1;
  };
  Registry.prototype.learnTitle = function (display) {
    if (!display) return;
    var k = titleKey(display);
    var m = this.titles[k] || (this.titles[k] = {});
    m[display] = (m[display] || 0) + 1;
  };
  function pickBest(m) {
    var best = "", n = -1;
    for (var d in m) {
      if (m[d] > n) { n = m[d]; best = d; }
    }
    return best;
  }
  Registry.prototype.name = function (display) {
    if (!display) return "";
    var m = this.names[nameKey(display)];
    return m ? pickBest(m) : display;
  };
  Registry.prototype.title = function (display) {
    if (!display) return "";
    var m = this.titles[titleKey(display)];
    return m ? pickBest(m) : display;
  };
  Registry.prototype.learnDept = function (display) {
    if (!display) return;
    var k = titleKey(display);
    var m = this.depts[k] || (this.depts[k] = {});
    m[display] = (m[display] || 0) + 1;
  };
  Registry.prototype.dept = function (display) {
    if (!display) return "";
    var m = this.depts[titleKey(display)];
    return m ? pickBest(m) : display;
  };

  /** One Form 23 people field as a clean role.
   *  kind: "applicant" | "manager" | "unitHead" | "dept". */
  function roleOf(raw, reg, kind) {
    var isDept = kind === "dept";
    var p = splitPerson(raw, isDept);
    if (isDept) {
      var d = reg.dept(deptName(p.title));
      return {
        raw: U.cellText(raw),
        name: "",
        title: d,
        key: titleKey(d),
        label: d
      };
    }
    var name = reg.name(p.name);
    var title = reg.title(p.title);
    var label = title ? (name ? name + " - " + title : title) : name;
    var key = isDept ? titleKey(title) : nameKey(name) + "|" + titleKey(title);
    return {
      raw: U.cellText(raw),
      name: name,
      title: title,
      key: key,
      label: label
    };
  }

  /* "به شماره نامه686433" -> "686433". The word نامه must stand alone
   * (not the end of برنامه) and the number must follow within 25 characters. */
  var LETTER_RE = /(?:^|[^\u0600-\u06FF\u200c])نامه[^\d\n]{0,25}?(\d{5,8})/;
  function extractLetter(text) {
    var s = U.asciiDigits(U.cellText(text));
    var m = LETTER_RE.exec(s);
    return m ? m[1] : "";
  }
  function letterFromRow(r) {
    return extractLetter(r.jahatestefadeh) || extractLetter(r.tozihat2);
  }

  function isService(desc) {
    var n = U.normalizeFa(desc);
    for (var i = 0; i < S.serviceKeywords.length; i++) {
      if (n.indexOf(U.normalizeFa(S.serviceKeywords[i])) !== -1) return true;
    }
    return false;
  }

  function isPseudoMesc(code, orderNo, lineNo) {
    var d = U.digitsOnly(code);
    if (d.length !== 14 || !orderNo || !lineNo) return false;
    return d.slice(7, 12) === orderNo.slice(-5) && parseInt(d.slice(12), 10) === lineNo;
  }

  function qtyText(pairs) {
    /* pairs: [{qty, unit}] -> {text, title, unit, mixed} */
    var byUnit = {};
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i];
      if (!p || p.qty === null || p.qty === undefined || !isFinite(p.qty)) continue;
      var key = normUnit(p.unit) || "";
      if (!byUnit[key]) byUnit[key] = 0;
      byUnit[key] += p.qty;
    }
    var keys = Object.keys(byUnit).filter(function (k) { return byUnit[k] !== 0; });
    if (!keys.length) return { text: "", title: "", unit: "", mixed: false };
    keys.sort(function (a, b) { return Math.abs(byUnit[b]) - Math.abs(byUnit[a]); });
    var main = keys[0];
    var text = U.fmtNum(byUnit[main]);
    var title = keys.map(function (k) { return U.fmtNum(byUnit[k]) + " " + (k || "بدون واحد"); }).join(" — ");
    return { text: text, title: title, unit: main, mixed: keys.length > 1 };
  }

  /** Text used by the search box: every column a user may type, including the
   *  letter number entered by hand and the MESC codes of the order lines. */
  function searchText(o) {
    var mescs = [];
    var lines = o.lines || [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].mesc) mescs.push(lines[i].mesc);
      if (lines[i].mescRaw && lines[i].mescRaw !== lines[i].mesc) mescs.push(lines[i].mescRaw);
    }
    return U.normalizeFa([
      o.formNumber, o.orderNo, o.letterNo, o.unit, o.applicantName, o.applicantTitle,
      o.applicantRaw, o.applicantDept, o.deptRaw, o.managerRaw, o.unitHeadRaw,
      o.managerName, o.unitHead,
      o.purpose, o.notes, o.status, o.statusReason, o.buyer, o.purchaseLevel, o.vendor,
      (o.itemDescs || []).join(" "), (o.relForms || []).join(" "), (o.relStatuses || []).join(" "),
      (o.deliverNumbers || []).join(" "), (o.lineDescs || []).join(" "),
      (o.deliverDescs || []).join(" "), mescs.join(" ")
    ].join(" "));
  }

  function addIssue(issues, code, severity, message, sample) {
    var rec = issues[code];
    if (!rec) {
      rec = issues[code] = { code: code, severity: severity, count: 0, samples: [] };
    }
    rec.count++;
    if (sample && rec.samples.length < 6 && rec.samples.indexOf(sample) === -1) rec.samples.push(sample);
  }

  function timeMatch(o, year, month) {
    if (!year && !month) return true;
    var d = o.createDate;
    if (!d) return false;
    if (year && d.jy !== +year) return false;
    if (month && d.jm !== +month) return false;
    return true;
  }

  /** Dropdown lists at one point of time. year and month are "" (all) or a
   *  number. Returns {status, applicant, manager, unitHead, dept}, each a list
   *  of {value, label, count}. A person option is one person in one role at
   *  that time. A dept option is the title only, with no person name. */
  function filterOptions(model, year, month) {
    var lists = { status: {}, applicant: {}, manager: {}, unitHead: {}, dept: {} };
    var orders = (model && model.orders) || [];
    function addOpt(list, value, label) {
      if (!label || !value) return;
      if (!list[value]) list[value] = { value: value, label: label, count: 0 };
      list[value].count++;
    }
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      if (!timeMatch(o, year, month)) continue;
      addOpt(lists.status, o.status, o.status);
      addOpt(lists.applicant, o.applicantKey, o.applicantLabel);
      addOpt(lists.manager, o.managerKey, o.managerLabel);
      addOpt(lists.unitHead, o.unitHeadKey, o.unitHeadLabel);
      addOpt(lists.dept, o.deptKey, o.deptLabel);
    }
    var out = {};
    ["status", "applicant", "manager", "unitHead", "dept"].forEach(function (f) {
      out[f] = Object.keys(lists[f]).map(function (k) { return lists[f][k]; })
        .sort(function (a, b) { return a.label.localeCompare(b.label, "fa"); });
    });
    return out;
  }

  /** True when an order passes the report filter. A list means "one of these". */
  function matches(o, f) {
    f = f || {};
    function inList(sel, v) {
      if (!sel || !sel.length) return true;
      return sel.indexOf(v) !== -1;
    }
    if (f.hideDrafts && o.statusKind === "draft") return false;
    if (f.year && (!o.createDate || o.createDate.jy !== +f.year)) return false;
    if (f.month && (!o.createDate || o.createDate.jm !== +f.month)) return false;
    if (!inList(f.status, o.status)) return false;
    if (!inList(f.applicant, o.applicantKey)) return false;
    if (!inList(f.manager, o.managerKey)) return false;
    if (!inList(f.unitHead, o.unitHeadKey)) return false;
    if (!inList(f.dept, o.deptKey)) return false;
    if (f.q && o.search.indexOf(f.q) === -1) return false;
    return true;
  }

  function build(parsed, opts) {
    opts = opts || {};
    var letters = opts.letters || {};
    var today = D.todayJalali();
    var issues = {};
    var unknownStatuses = {};

    /* ---------------- orders ---------------- */
    var orders = [];
    var orderByNo = {};
    var orderByForm = {};
    var tailIndex = {};

    var h23 = parsed.f23.header;
    /* learn the clean display form of every person and title first, so one
       person or one title is shown the same way on every row */
    var reg = new Registry();
    if (h23) {
      for (var pi = 0; pi < h23.rows.length; pi++) {
        var pr0 = h23.rows[pi];
        var ap0 = splitPerson(pr0.Applicant, false);
        reg.learnName(ap0.name); reg.learnTitle(ap0.title);
        var mp0 = splitPerson(pr0.namemodirrr, false);
        reg.learnName(mp0.name); reg.learnTitle(mp0.title);
        var up0 = splitPerson(pr0.reisvahed, false);
        reg.learnName(up0.name); reg.learnTitle(up0.title);
        var dp0 = splitPerson(pr0.reisemoteghazi11, true);
        var dd0 = deptName(dp0.title);
        if (!dd0) dd0 = deptName(splitPerson(pr0.namemodirrr, false).title);
        reg.learnDept(dd0);
      }
    }
    if (h23) {
      for (var i = 0; i < h23.rows.length; i++) {
        var r = h23.rows[i];
        var formNumber = U.cellText(r.FormNumber);
        if (!formNumber) continue;
        if (orderByForm[formNumber]) continue;

        var m = U.asciiDigits(formNumber).match(/^(\d{4})\s*\/\s*(\d+)$/);
        var year = m ? +m[1] : 0;
        var serial = m ? +m[2] : 0;
        var status = U.cellText(r.FormStatus);
        var kind = statusKind(status);
        if (kind === "unknown" && U.normalizeFa(status)) unknownStatuses[status] = (unknownStatuses[status] || 0) + 1;

        var orderNoRaw = U.cellText(r.shomarehparvandeh);
        var orderNo = orderNoOf(orderNoRaw);
        if (!orderNo && U.digitsOnly(orderNoRaw)) {
          addIssue(issues, "BAD_ORDER_NO", "warn", "شماره پرونده خارج از قاعده ۸ رقمی است", formNumber);
        }
        var source = U.cellText(r.manbakharid) || "AD";

        var createDate = D.fromCell(r.CreateDatePersian) || D.fromCell(r.CreateDate);
        var acceptDate = D.fromCell(r.PersianAcceptanceDate);
        if (D.isPlaceholder(acceptDate, S.placeholderDates)) acceptDate = null;

        var needDate = D.fromCell(r.tarikh2niyaz) || D.fromCell(r.tarikhniyaz);
        if (D.isPlaceholder(needDate, S.placeholderDates)) {
          addIssue(issues, "PLACEHOLDER_DATE", "info", "تاریخ نیاز برابر مقدار پیش‌فرض سامانه است", formNumber);
          needDate = null;
        }

        var person = parseApplicant(r.Applicant);
        var appRole = roleOf(r.Applicant, reg, "applicant");
        var mgrRole = roleOf(r.namemodirrr, reg, "manager");
        var headRole = roleOf(r.reisvahed, reg, "unitHead");
        var deptRole = roleOf(r.reisemoteghazi11, reg, "dept");
        /* no unit head field (or an empty one): the manager title gives the department */
        if (!deptRole.label) deptRole = roleOf(r.namemodirrr, reg, "dept");
        var purchaseType = U.cellText(r.noetayeh) || "";
        var order = {
          formNumber: formNumber,
          year: year,
          serial: serial,
          status: status,
          statusKind: kind,
          statusReason: U.cellText(r.FormStatusReason),
          creator: U.cellText(r.Creator),
          applicantName: person.name,
          applicantTitle: person.title,
          applicantLabel: appRole.label,
          applicantKey: appRole.key,
          managerRaw: U.cellText(r.namemodirrr),
          managerLabel: mgrRole.label,
          managerKey: mgrRole.key,
          unitHeadRaw: U.cellText(r.reisvahed),
          unitHeadLabel: headRole.label,
          unitHeadKey: headRole.key,
          deptRaw: U.cellText(r.reisemoteghazi11),
          deptLabel: deptRole.label,
          deptKey: deptRole.key,
          createDate: createDate,
          acceptDate: acceptDate,
          needDate: needDate,
          unit: U.cellText(r.jahatestefadeh_27),
          purpose: U.cellText(r.jahatestefadeh),
          notes: U.cellText(r.tozihat2),
          applicantRaw: U.cellText(r.Applicant),
          applicantDept: deptRole.label,
          managerName: mgrRole.label,
          unitHead: headRole.label,
          itemDescs: [],
          orderNo: orderNo,
          source: source,
          purchaseType: purchaseType,
          purchaseLevel: U.cellText(r.satehkharid),
          buyer: U.cellText(r.mamorkharid1),
          urgency: U.cellText(r.foriatkharid),
          lines: [],
          lineByNo: {},
          deliveredWith67: [],
          vendor: "",
          continuePurchase: "",
          letterAuto: letterFromRow(r),
          letterNo: orderNo && letters[orderNo] ? letters[orderNo] : letterFromRow(r),
          isCorrection: U.normalizeFa(r.bargdarkhastavaliyeh_22) === "true"
        };
        orders.push(order);
        orderByForm[formNumber] = order;
        if (orderNo) {
          orderByNo[orderNo] = order;
          var t = orderNo.slice(-5);
          if (tailIndex[t]) tailIndex[t].push(orderNo); else tailIndex[t] = [orderNo];
        }
      }
    }
    /* a duplicate FormNumber keeps the first row */
    var seen = {};
    orders = orders.filter(function (o) {
      if (seen[o.formNumber]) return false;
      seen[o.formNumber] = 1;
      return true;
    });

    /* ---------------- order lines ---------------- */
    var orderLines = [];
    var i23 = parsed.f23.items;
    if (i23) {
      for (var j = 0; j < i23.rows.length; j++) {
        var lr = i23.rows[j];
        var fn = U.cellText(lr.FormNumber);
        var order = orderByForm[fn];
        if (!order) {
          addIssue(issues, "ORPHAN_CHILD", "warn", "سطر اقلام برای فرم ناشناخته", fn);
          continue;
        }
        var desc = U.cellText(lr.sharhkala).replace(/\s+\n/g, "\n");
        var itemCode = U.cellText(lr.koamaliati);
        /* شرح: column B (koamaliati) and column C (sharhkala) of every item row.
           With no description column in the file, the line code alone is not a شرح. */
        if (desc) order.itemDescs.push(itemCode ? itemCode + ") " + desc : desc);
        var qty = U.parseNum(lr.meghdar);
        if (!desc && (qty === null || qty === 0)) {
          addIssue(issues, "EMPTY_ITEM_ROW", "info", "سطر بدون شرح و مقدار حذف شد", fn);
          continue;
        }
        var lineNoRaw = U.digitsOnly(lr.koamaliati);
        var lineNo = lineNoRaw ? parseInt(lineNoRaw, 10) : order.lines.length + 1;
        var line = {
          order: order,
          orderNo: order.orderNo,
          formNumber: fn,
          lineNo: lineNo,
          key: (order.orderNo ? order.orderNo : "PENDING:" + fn) + "#" + lineNo,
          desc: desc,
          qty: qty,
          unit: U.cellText(lr.vahedkala),
          mescRaw: U.cellText(lr.shomaretabaghehbandi),
          mesc: U.cellText(lr.shomaretabaghehbandi),
          mescSource: "class",
          isService: isService(desc),
          delivered: 0,
          inProgress: 0,
          deliveredQty: [],
          deliveredUnits: {},
          unitMismatch: false,
          links: []
        };
        order.lines.push(line);
        if (!order.lineByNo[lineNo]) order.lineByNo[lineNo] = line;
        orderLines.push(line);
      }
    }

    /* serial sheet */
    var s23 = parsed.f23.serial;
    if (s23) {
      for (var k = 0; k < s23.rows.length; k++) {
        var sr = s23.rows[k];
        var o2 = orderByForm[U.cellText(sr.FormNumber)];
        if (!o2) continue;
        o2.serial12 = U.cellText(sr.shoreserial1);
        o2.center = U.cellText(sr.shomaremarkaz);
        o2.itemCountHeader = U.parseNum(sr.tedadaghlam);
      }
    }

    /* purchase sheet */
    var p23 = parsed.f23.purchase;
    if (p23) {
      for (var q = 0; q < p23.rows.length; q++) {
        var pr = p23.rows[q];
        var o3 = orderByForm[U.cellText(pr.FormNumber)];
        if (!o3) continue;
        var vendor = U.cellText(pr.nameforoshandeh);
        if (vendor && S.placeholderValues.indexOf(vendor) === -1) o3.vendor = vendor;
        o3.continuePurchase = U.cellText(pr.ravalkharid);
      }
    }

    /* ---------------- deliveries ---------------- */
    var deliveries = [];
    var deliveryByForm = {};
    var h67 = parsed.f67.header;
    if (h67) {
      for (var a = 0; a < h67.rows.length; a++) {
        var dr = h67.rows[a];
        var dfn = U.cellText(dr.FormNumber);
        if (!dfn) continue;
        if (deliveryByForm[dfn]) continue;
        var dstatus = U.cellText(dr.FormStatus);
        var dkind = statusKind(dstatus);
        if (dkind === "unknown" && U.normalizeFa(dstatus)) unknownStatuses[dstatus] = (unknownStatuses[dstatus] || 0) + 1;

        var dApply = D.fromCell(dr.tarikh);
        if (D.isPlaceholder(dApply, S.placeholderDates)) {
          addIssue(issues, "PLACEHOLDER_DATE", "info", "تاریخ فرم ۶۷ برابر مقدار پیش‌فرض سامانه است", dfn);
          dApply = null;
        }
        var dAccept = D.fromCell(dr.PersianAcceptanceDate);
        if (D.isPlaceholder(dAccept, S.placeholderDates)) dAccept = null;

        var dperson = parseApplicant(dr.Applicant);
        var dv = {
          formNumber: dfn,
          status: dstatus,
          statusKind: dkind,
          statusReason: U.cellText(dr.FormStatusReason),
          createDate: D.fromCell(dr.CreateDatePersian) || D.fromCell(dr.CreateDate),
          acceptDate: dAccept,
          applyDate: dApply,
          applicantName: dperson.name,
          applicantTitle: dperson.title,
          receiver: U.cellText(dr.nametahvil),
          personnel: U.cellText(dr.shomarepersoneli),
          unit: U.cellText(dr.namevahed),
          headerOrderNo: orderNoOf(dr.shomarehsefaresh),
          orderNoRaw: U.cellText(dr.shomarehsefaresh),
          source: U.cellText(dr.noekharid) || "AD",
          tempReceipt: U.cellText(dr.shomaremovaghat),
          warehouse: U.cellText(dr.shomarehanbar),
          tedad: U.parseNum(dr.tedad),
          note: U.cellText(dr.tozihat1lozom),
          lines: []
        };
        deliveries.push(dv);
        deliveryByForm[dfn] = dv;
      }
    }

    /* ---------------- delivery lines + linking ---------------- */
    var deliveryLines = [];
    var i67 = parsed.f67.items;
    var linkStats = { exact: 0, mesc: 0, desc: 0, orderOnly: 0, unlinked: 0, orderNotFound: 0, qtyConflict: 0 };

    if (i67) {
      for (var b = 0; b < i67.rows.length; b++) {
        var line67 = i67.rows[b];
        var lfn = U.cellText(line67.FormNumber);
        var dv2 = deliveryByForm[lfn];
        if (!dv2) {
          addIssue(issues, "ORPHAN_CHILD", "warn", "سطر تحویل برای فرم ناشناخته", lfn);
          continue;
        }
        var qH = U.parseNum(line67.quantity_1);
        var qB = U.parseNum(line67.quantity);
        var uH = U.cellText(line67.UNIT2);
        var uB = U.cellText(line67.UNIT1);
        var desc67 = U.cellText(line67.ITEMDESCRIPTION);

        if (qH === null && qB === null && !uH && !uB && !desc67) {
          continue; /* draft form with an empty row */
        }
        if (qH !== null && qB !== null && qH !== qB) {
          linkStats.qtyConflict++;
          addIssue(issues, "QTY_GROUP_CONFLICT", "info", "مقدار ستون H با ستون B برابر نیست (ستون H استفاده شد)", lfn);
        }
        var qty = qH !== null ? qH : qB;
        var unit = uH || uB;

        var mescD = U.cellText(line67.MESC);
        var mescJ = U.cellText(line67.MESC_42);
        if (mescD && mescJ && U.digitsOnly(mescD) !== U.digitsOnly(mescJ)) {
          addIssue(issues, "MESC_CONFLICT", "info", "کد MESC در دو ستون اختلاف دارد (ستون D استفاده شد)", lfn);
        }
        var mesc = mescD || mescJ;
        /* computed here, once: the copy below used to read a variable that was
           only assigned on the fallback path, so exact links lost the MESC */
        var mDigits = U.digitsOnly(mesc);

        var lineNoRaw67 = U.cellText(line67.ITNO) || U.cellText(line67.ITNO_30);
        var lineNo67 = lineNoRaw67 ? parseInt(U.digitsOnly(lineNoRaw67) || "0", 10) : null;

        var refRaw = U.cellText(line67.shomaredarkhast);
        var refDigits = U.digitsOnly(refRaw);
        if (refRaw && refDigits.length > 8 && refDigits !== refRaw && refDigits.length < 12) {
          addIssue(issues, "PRECISION_LOST", "info", "شماره درخواست کامل نیست؛ از پنج رقم آخر استفاده شد", lfn);
        }

        var orderNo = null;
        if (refDigits.length === 8 && refDigits.slice(0, 2) === "23") orderNo = refDigits;
        else if (refDigits.length > 8) {
          var tail = refDigits.slice(-5);
          var cand = tailIndex[tail];
          if (cand && cand.length === 1) orderNo = cand[0];
        }
        if (!orderNo && dv2.headerOrderNo) orderNo = dv2.headerOrderNo;

        var dline = {
          delivery: dv2,
          formNumber: lfn,
          lineNo: lineNo67,
          desc: desc67,
          qty: qty,
          unit: unit,
          mesc: mesc,
          refRaw: refRaw || U.cellText(line67.shomaredarkhast),
          orderNo: orderNo,
          orderLine: null,
          confidence: "none",
          statusKind: dv2.statusKind
        };
        deliveryLines.push(dline);
        dv2.lines.push(dline);

        /* ---- link ---- */
        var targetOrder = orderNo ? orderByNo[orderNo] : null;
        if (!orderNo) {
          linkStats.unlinked++;
          addIssue(issues, "UNLINKED_DELIVERY", "info", "تحویل بدون شماره سفارش (برداشت از انبار یا فرم بی‌مرجع)", lfn);
          continue;
        }
        if (!targetOrder) {
          linkStats.orderNotFound++;
          addIssue(issues, "LINK_ORDER_NOT_IN_23", "info",
            "شماره سفارش این تحویل در خروجی فرم ۲۳ نیست (معمولاً سفارش‌های قدیمی‌تر)", orderNo);
          continue;
        }
        var target = lineNo67 !== null ? targetOrder.lineByNo[lineNo67] : null;
        if (target) {
          dline.orderLine = target;
          dline.confidence = "exact";
          linkStats.exact++;
        } else {
          if (mDigits) {
            for (var c = 0; c < targetOrder.lines.length; c++) {
              var cand2 = targetOrder.lines[c];
              if (!cand2.mesc) continue;
              if (U.digitsOnly(cand2.mesc) === mDigits) { target = cand2; dline.confidence = "mesc"; break; }
            }
          }
          if (target) {
            dline.orderLine = target;
            linkStats.mesc++;
          } else if (desc67 && targetOrder.lines.length) {
            var best = null, bestScore = 0;
            for (var e = 0; e < targetOrder.lines.length; e++) {
              var sc = U.similarity(desc67, targetOrder.lines[e].desc);
              if (sc > bestScore) { bestScore = sc; best = targetOrder.lines[e]; }
            }
            if (best && bestScore >= 0.6) {
              target = best;
              dline.orderLine = best;
              dline.confidence = "desc";
              linkStats.desc++;
              addIssue(issues, "LINK_WEAK", "warn", "اتصال تحویل با تطبیق شرح انجام شد؛ بازبینی لازم است", lfn);
            }
          }
          if (!dline.orderLine) {
            linkStats.orderOnly++;
            addIssue(issues, "LINK_UNALLOCATED", "warn", "سفارش شناخته شد ولی سطر متناظر پیدا نشد", lfn);
          }
        }

        /* ---- MESC of the order line, from the delivery line ---- */
        if (dline.orderLine && !dline.orderLine.mesc && mDigits) {
          dline.orderLine.mesc = mesc;
          dline.orderLine.mescSource = "f67";
        }
        dline.orderLine && dline.orderLine.links.push(dline);
      }
    }

    /* ---------------- which Form 23 order each 67 form belongs to ---------------- */
    /* Lines are the main evidence (their shomaredarkhast points to the order);
       a 67 header with no linked line falls back to its own shomarehsefaresh. */
    var dvByOrder = {};
    deliveries.forEach(function (d) {
      var found = [];
      for (var ii = 0; ii < d.lines.length; ii++) {
        var on = d.lines[ii].orderNo;
        if (on && orderByNo[on] && found.indexOf(on) === -1) found.push(on);
      }
      if (!found.length && d.headerOrderNo && orderByNo[d.headerOrderNo]) found.push(d.headerOrderNo);
      d.orderNos = found;
      found.forEach(function (n) {
        if (!dvByOrder[n]) dvByOrder[n] = [];
        dvByOrder[n].push(d);
      });
    });

    /* ---------------- quantities per order line ---------------- */
    for (var g = 0; g < orderLines.length; g++) {
      var ol = orderLines[g];
      ol.deliveredUnits = {};
      for (var h = 0; h < ol.links.length; h++) {
        var dl = ol.links[h];
        var isFinal = dl.statusKind === "final";
        var isProgress = dl.statusKind === "inprogress" || dl.statusKind === "submitted";
        if (!isFinal && !isProgress) continue;
        var q = dl.qty === null ? 0 : dl.qty;
        var sameUnit = !normUnit(dl.unit) || !normUnit(ol.unit) || normUnit(dl.unit) === normUnit(ol.unit);
        if (!sameUnit) {
          var conv = null;
          for (var cc = 0; cc < S.unitConversions.length; cc++) {
            var t2 = S.unitConversions[cc];
            if (normUnit(t2.from) === normUnit(dl.unit) && normUnit(t2.to) === normUnit(ol.unit)) { conv = t2.factor; break; }
          }
          if (conv) { q = q * conv; }
          else {
            ol.unitMismatch = true;
            dl.unitMismatch = true;
            addIssue(issues, "UNIT_MISMATCH", "warn", "واحد سفارش «" + ol.unit + "» و واحد تحویل «" + dl.unit + "» یکی نیست", ol.order.formNumber + " / سطر " + ol.lineNo);
            continue;
          }
        }
        if (isFinal) ol.delivered += q; else ol.inProgress += q;
      }
    }

    /* ---------------- measures ---------------- */
    function lineState(ol) {
      if (!ol.order.orderNo) return "PENDING";
      if (ol.qty === null) return "NODATA";
      if (ol.unitMismatch) return "UNIT";
      if (ol.delivered > ol.qty + 1e-9) return "OVER";
      if (ol.qty > 0 && ol.delivered >= ol.qty - 1e-9) return "DONE";
      if (ol.delivered > 0) return "PARTIAL";
      return "OPEN";
    }

    for (var n = 0; n < orderLines.length; n++) {
      var ln = orderLines[n];
      ln.state = lineState(ln);
      ln.remaining = ln.qty === null ? null : Math.max(ln.qty - ln.delivered, 0);
      ln.fulfillment = ln.qty ? ln.delivered / ln.qty : null;
      ln.ageDays = ln.order.createDate ? D.diffDays(today.jdn, ln.order.createDate.jdn) : null;
      ln.overdueDays = null;
      if (ln.order.needDate && ln.state !== "DONE") {
        ln.overdueDays = Math.max(D.diffDays(today.jdn, ln.order.needDate.jdn), 0);
      }
      ln.mescIsPseudo = isPseudoMesc(ln.mesc, ln.orderNo, ln.lineNo);
    }

    /* ---------------- order aggregates ---------------- */
    for (var p = 0; p < orders.length; p++) {
      var od = orders[p];
      od.active = od.statusKind !== "draft" && od.statusKind !== "cancelled";
      od.isCorrection = !!(od.isCorrection && od.orderNo);
      od.orderedPairs = od.lines.map(function (l) { return { qty: l.qty, unit: l.unit }; });
      od.deliverPairs = [];
      od.deliverNumbers = [];
      od.deliverDescs = [];
      od.lineDescs = [];
      od.openLines = 0;
      od.overdueLines = 0;
      od.serviceLines = 0;
      for (var z = 0; z < od.lines.length; z++) {
        var l2 = od.lines[z];
        if (l2.qty !== null) od.deliverPairs.push({ qty: l2.delivered, unit: l2.unit });
        od.lineDescs.push(l2.desc);
        if (l2.isService) od.serviceLines++;
        if (l2.state === "OPEN" || l2.state === "PARTIAL" || l2.state === "PENDING" || l2.state === "UNIT") od.openLines++;
        if (l2.overdueDays === null ? false : l2.overdueDays > 0) od.overdueLines++;
        for (var y = 0; y < l2.links.length; y++) {
          var ddl = l2.links[y];
          if (ddl.statusKind !== "final") continue;
          if (od.deliverNumbers.indexOf(ddl.formNumber) === -1) od.deliverNumbers.push(ddl.formNumber);
          if (ddl.desc && od.deliverDescs.indexOf(ddl.desc) === -1) od.deliverDescs.push(ddl.desc);
        }
      }
      if (!od.lines.length) {
        od.state = !od.orderNo ? "PENDING" : "NODATA";
      } else if (od.lines.every(function (l) { return l.state === "DONE"; })) od.state = "DONE";
      else if (od.deliverPairs.some(function (x) { return x.qty > 0; })) od.state = "PARTIAL";
      else od.state = !od.orderNo ? "PENDING" : "OPEN";

      var q23 = qtyText(od.orderedPairs);
      var q67 = qtyText(od.deliverPairs);
      od.qty23 = q23;
      od.qty67 = q67;

      var firstDeliver = null;
      for (var w = 0; w < od.lines.length; w++) {
        for (var v = 0; v < od.lines[w].links.length; v++) {
          var dl2 = od.lines[w].links[v];
          if (dl2.statusKind !== "final") continue;
          var dt = dl2.delivery.acceptDate || dl2.delivery.applyDate;
          if (dt && (!firstDeliver || dt.jdn < firstDeliver.jdn)) firstDeliver = dt;
        }
      }
      od.firstDelivery = firstDeliver;
      od.leadTimeDays = (firstDeliver && od.acceptDate) ? D.diffDays(firstDeliver.jdn, od.acceptDate.jdn) : null;

      /* the 10 report columns of سفارشات, with their sources:
       * شماره فرم 23 (FormNumber 23), شماره نامه (letter text in jahatestefadeh / tozihat2),
       * تاريخ صدور (CreateDatePersian), واحد (jahatestefadeh_27), پروژه / واحد (jahatestefadeh),
       * شرح (Datagrid1: koamaliati + sharhkala of every item row), وضعيت (FormStatus 23),
       * شماره سفارش (shomarehsefaresh of the related 67), شماره فرم 67 (FormNumber 67),
       * وضعیت فرم 67 مربوطه (FormStatus 67).
       * A value with no source stays "" on purpose. */
      var rel = (od.orderNo && dvByOrder[od.orderNo]) || [];
      var relOrders = [];
      rel.forEach(function (d) {
        if (d.orderNoRaw && relOrders.indexOf(d.orderNoRaw) === -1) relOrders.push(d.orderNoRaw);
      });
      od.related67 = rel;
      od.relForms = rel.map(function (d) { return d.formNumber; });
      od.relStatuses = rel.map(function (d) { return d.status; });
      od.relOrderVals = relOrders;
      od.report = [
        od.formNumber,                                         /* 0 شماره فرم 23 */
        od.letterNo || "",                                     /* 1 شماره نامه */
        od.createDate ? D.jalaliStr(od.createDate) : "",       /* 2 تاريخ صدور */
        od.unit,                                               /* 3 واحد */
        od.purpose,                                            /* 4 پروژه / واحد */
        od.itemDescs.join(" , "),                              /* 5 شرح */
        od.status,                                             /* 6 وضعيت */
        relOrders.join(" , "),                                 /* 7 شماره سفارش */
        od.relForms.join(" , "),                               /* 8 شماره فرم 67 */
        od.relStatuses.join(" , ")                             /* 9 وضعیت فرم 67 مربوطه */
      ];
      od.reportMeta = [
        { title: "شماره فرم ۲۳" },
        { title: "شماره نامه (از متن jahatestefadeh یا tozihat2)" },
        { title: "تاریخ صدور (شمسی)" },
        { title: "واحد (jahatestefadeh_27)" },
        { title: "پروژه / واحد (jahatestefadeh)" },
        { title: "شرح اقلام (Datagrid1: کد عملیاتی و شرح کالا)" },
        { title: "وضعیت فرم ۲۳" + (od.statusReason ? " — دلیل: " + od.statusReason : "") },
        { title: "شماره سفارش (shomarehsefaresh فرم ۶۷)" },
        { title: "شماره فرم ۶۷ مربوط" },
        { title: "وضعیت فرم ۶۷ مربوط" }
      ];
      od.analysis = [
        String(od.serial || ""),
        od.createDate ? D.jalaliStr(od.createDate) : "",
        od.createDate ? D.gregStr(od.createDate) : "",
        U.uniq(od.lines.map(function (l) { return normUnit(l.unit); })).join(" , "),
        od.qty23.text && od.qty67.text ? U.pct((q67total(od) / q23total(od)) * 100) : "",
        String(U.fmtNum(q23total(od) - q67total(od))),
        App.i18n.state[od.state] || od.state,
        od.buyer,
        od.purchaseLevel,
        od.urgency
      ];
      od.search = searchText(od);
    }

    function q23total(o) {
      var t = 0;
      for (var i2 = 0; i2 < o.lines.length; i2++) if (o.lines[i2].qty !== null) t += o.lines[i2].qty;
      return t;
    }
    function q67total(o) {
      var t = 0;
      for (var i3 = 0; i3 < o.lines.length; i3++) t += o.lines[i3].delivered || 0;
      return t;
    }

    /* ---------------- MESC rollup (real codes only) ---------------- */
    var mescMap = {};
    function mescRec(code) {
      if (!mescMap[code]) {
        mescMap[code] = {
          code: code, ordered: 0, delivered: 0, inProgress: 0, remaining: 0,
          unlinkedIssued: 0, orders: {}, orderCount: 0, lineCount: 0,
          lastOrder: null, lastDelivery: null, leadTimes: [], units: {},
          desc: "", isPseudo: false
        };
      }
      return mescMap[code];
    }
    for (var m2 = 0; m2 < orderLines.length; m2++) {
      var l3 = orderLines[m2];
      if (!l3.mesc) continue;
      var code = U.digitsOnly(l3.mesc) || U.cellText(l3.mesc);
      var rec = mescRec(code);
      rec.isPseudo = rec.isPseudo || l3.mescIsPseudo;
      if (!rec.desc && l3.desc) rec.desc = l3.desc;
      rec.lineCount++;
      rec.ordered += l3.qty || 0;
      rec.delivered += l3.delivered || 0;
      rec.inProgress += l3.inProgress || 0;
      rec.remaining += l3.remaining || 0;
      rec.orders[l3.formNumber] = 1;
      rec.units[normUnit(l3.unit)] = 1;
      if (l3.order.createDate && (!rec.lastOrder || l3.order.createDate.jdn > rec.lastOrder.jdn)) rec.lastOrder = l3.order.createDate;
      if (l3.order.leadTimeDays !== null && l3.order.leadTimeDays !== undefined) rec.leadTimes.push(l3.order.leadTimeDays);
      for (var L = 0; L < l3.links.length; L++) {
        var dl3 = l3.links[L];
        if (dl3.statusKind !== "final") continue;
        var dd = dl3.delivery.acceptDate || dl3.delivery.applyDate;
        if (dd && (!rec.lastDelivery || dd.jdn > rec.lastDelivery.jdn)) rec.lastDelivery = dd;
      }
    }
    for (var m3 = 0; m3 < deliveryLines.length; m3++) {
      var d4 = deliveryLines[m3];
      if (d4.orderLine) continue;
      if (!d4.mesc) continue;
      var code2 = U.digitsOnly(d4.mesc) || U.cellText(d4.mesc);
      var rec2 = mescRec(code2);
      if (d4.statusKind === "final") rec2.unlinkedIssued += d4.qty || 0;
      if (!rec2.desc && d4.desc) rec2.desc = d4.desc;
    }
    for (var key in mescMap) {
      var rec3 = mescMap[key];
      rec3.orderCount = Object.keys(rec3.orders).length;
      rec3.avgLead = rec3.leadTimes.length ? U.sum(rec3.leadTimes) / rec3.leadTimes.length : null;
      rec3.multiUnit = Object.keys(rec3.units).length > 1;
    }

    /* ---------------- counters, KPIs, dashboard data ---------------- */
    var stats = {
      orders: orders.length,
      orderLines: orderLines.length,
      deliveries: deliveries.length,
      deliveryLines: deliveryLines.length,
      formsWithItems: orders.filter(function (o) { return o.lines.length; }).length,
      formsWithoutItems: orders.filter(function (o) { return !o.lines.length; }).length,
      withOrderNo: orders.filter(function (o) { return !!o.orderNo; }).length,
      pendingOrderNo: orders.filter(function (o) { return !o.orderNo; }).length,
      final: orders.filter(function (o) { return o.statusKind === "final"; }).length,
      draft: orders.filter(function (o) { return o.statusKind === "draft"; }).length,
      cancelled: orders.filter(function (o) { return o.statusKind === "cancelled"; }).length,
      inprogress: orders.filter(function (o) { return o.statusKind === "inprogress" || o.statusKind === "submitted"; }).length,
      deliveriesFinal: deliveries.filter(function (d) { return d.statusKind === "final"; }).length,
      deliveriesInProgress: deliveries.filter(function (d) { return d.statusKind === "inprogress" || d.statusKind === "submitted"; }).length,
      deliveriesCancelled: deliveries.filter(function (d) { return d.statusKind === "cancelled"; }).length,
      ordersWithDelivery: orders.filter(function (o) { return o.deliverNumbers.length; }).length,
      services: orderLines.filter(function (l) { return l.isService; }).length,
      unitMismatch: orderLines.filter(function (l) { return l.unitMismatch; }).length,
      noMesc: orderLines.filter(function (l) { return !l.mesc; }).length,
      linked: linkStats
    };

    var kpis = (function () {
      var openOrders = orders.filter(function (o) { return o.active && o.orderNo && o.openLines > 0; }).length;
      var openLines = orderLines.filter(function (l) {
        return l.order.active && l.order.orderNo && (l.state === "OPEN" || l.state === "PARTIAL" || l.state === "UNIT");
      }).length;
      var overdue = orderLines.filter(function (l) { return l.overdueDays !== null && l.overdueDays > 0 && l.state !== "DONE"; }).length;
      var dSum = 0, oSum = 0;
      for (var i4 = 0; i4 < orderLines.length; i4++) {
        var l4 = orderLines[i4];
        if (l4.unitMismatch || l4.isService) continue;
        if (l4.qty === null) continue;
        oSum += l4.qty; dSum += l4.delivered;
      }
      var unlinked = deliveryLines.filter(function (dl4) { return !dl4.orderLine && !dl4.orderNo; }).length;
      var orderNotFound = deliveryLines.filter(function (dl4) { return dl4.orderNo && !dl4.orderLine; }).length;
      return {
        openOrders: openOrders,
        openLines: openLines,
        overdue: overdue,
        fulfillment: oSum ? dSum / oSum : null,
        unlinkedLines: unlinked,
        unlinkedForms: deliveries.filter(function (d5) { return d5.lines.length && d5.lines.every(function (x) { return !x.orderLine; }); }).length,
        orderNotFoundLines: orderNotFound,
        pendingOrderNo: stats.pendingOrderNo,
        issueCount: Object.keys(issues).length
      };
    })();

    /* distinct filter lists */
    var years = U.uniq(orders.map(function (o) { return o.year; }).filter(function (y2) { return y2 > 0; }))
      .sort(function (a2, b2) { return b2 - a2; });
    var deliveryUnits = U.uniq(deliveries.map(function (d6) { return U.normalizeFa(d6.unit) ? d6.unit : ""; })
      .filter(Boolean)).sort();
    var statuses = U.uniq(orders.map(function (o) { return o.status; }).filter(Boolean)).sort();

    /* months present in the data, per Form 23 year */
    var monthsByYear = {}, allMonths = {};
    orders.forEach(function (o9) {
      if (!o9.createDate) return;
      var y9 = String(o9.createDate.jy);
      if (!monthsByYear[y9]) monthsByYear[y9] = {};
      monthsByYear[y9][o9.createDate.jm] = 1;
      allMonths[o9.createDate.jm] = 1;
    });
    Object.keys(monthsByYear).forEach(function (y9) {
      monthsByYear[y9] = Object.keys(monthsByYear[y9]).map(Number).sort(function (a9, b9) { return a9 - b9; });
    });
    var months = Object.keys(allMonths).map(Number).sort(function (a9, b9) { return a9 - b9; });

    /* filter lists for the 4 applicant fields of Form 23 (all times, clean labels) */
    var allOpts = filterOptions({ orders: orders }, "", "");
    var filterValues = {
      applicant: allOpts.applicant.map(function (x) { return x.label; }),
      manager: allOpts.manager.map(function (x) { return x.label; }),
      unitHead: allOpts.unitHead.map(function (x) { return x.label; }),
      dept: allOpts.dept.map(function (x) { return x.label; })
    };

    /* monthly deliveries (count of final forms) */
    var monthly = {};
    for (var d7 = 0; d7 < deliveries.length; d7++) {
      var dv3 = deliveries[d7];
      if (dv3.statusKind !== "final") continue;
      var when = dv3.acceptDate || dv3.applyDate;
      if (!when) continue;
      var mk = D.monthKey(when);
      if (!monthly[mk]) monthly[mk] = { key: mk, year: when.jy, month: when.jm, forms: 0 };
      monthly[mk].forms++;
    }

    /* consumption per receiving unit */
    var unitTotals = {};
    for (var d8 = 0; d8 < deliveries.length; d8++) {
      var dv4 = deliveries[d8];
      if (dv4.statusKind !== "final") continue;
      var un = U.normalizeFa(dv4.unit) ? dv4.unit : "نامشخص";
      if (!unitTotals[un]) unitTotals[un] = { unit: un, forms: 0, lines: 0, withOrder: 0 };
      unitTotals[un].forms++;
      unitTotals[un].lines += dv4.lines.length;
      if (dv4.lines.some(function (x2) { return !!x2.orderLine; })) unitTotals[un].withOrder++;
    }

    var result = {
      generatedAt: new Date().toISOString(),
      today: today,
      files: parsed.fileInfo,
      warnings: parsed.warnings || [],
      errors: parsed.errors || [],
      orders: orders,
      orderLines: orderLines,
      deliveries: deliveries,
      deliveryLines: deliveryLines,
      orderByNo: orderByNo,
      deliveryByForm: deliveryByForm,
      mescMap: mescMap,
      issues: issues,
      unknownStatuses: unknownStatuses,
      stats: stats,
      kpis: kpis,
      years: years,
      months: months,
      monthsByYear: monthsByYear,
      statuses: statuses,
      filterValues: filterValues,
      deliveryUnits: deliveryUnits,
      monthly: monthly,
      unitTotals: unitTotals,
      linkStats: linkStats
    };

    /* sorted report rows: newest form first (year, then numeric serial) */
    result.reportSorted = orders.slice().sort(function (a3, b3) {
      if (a3.year !== b3.year) return b3.year - a3.year;
      if (a3.serial !== b3.serial) return b3.serial - a3.serial;
      return a3.formNumber < b3.formNumber ? 1 : -1;
    });
    return result;
  }

  return {
    build: build,
    searchText: searchText,
    statusKind: statusKind,
    orderNoOf: orderNoOf,
    isPseudoMesc: isPseudoMesc,
    isService: isService,
    normUnit: normUnit,
    parseApplicant: parseApplicant,
    splitPerson: splitPerson,
    cleanTitle: cleanTitle,
    deptName: deptName,
    titleKey: titleKey,
    nameKey: nameKey,
    filterOptions: filterOptions,
    matches: matches,
    qtyText: qtyText
  };
})();
