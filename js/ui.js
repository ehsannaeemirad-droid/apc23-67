/* Report table, upload panel, detail drawer and data-quality page. */
var App = App || {};

App.ui = (function () {
  "use strict";
  var U = App.util;
  var I = App.i18n;
  var D = App.dates;

  var model = null;
  var lastParsed = null;
  var settings = { faDigits: false, gregorian: false };
  var letters = {};
  var state = { q: "", year: "", status: "", hideDrafts: true, analysis: false, page: 0, pageSize: 100 };

  function num(n) {
    var s = U.fmtNum(n);
    return settings.faDigits ? U.faDigits(s) : s;
  }
  function esc(v) { return U.escapeHtml(v); }

  function badge(text, cls) {
    return '<span class="badge ' + cls + '">' + esc(text) + "</span>";
  }

  function stateBadge(code) {
    var label = I.state[code] || code || "—";
    return badge(label, I.stateClass[code] || "b-idle");
  }

  function statusBadge(order) {
    var k = order.statusKind;
    var cls = k === "final" ? "b-ok" : (k === "cancelled" ? "b-bad" : (k === "draft" ? "b-idle" : "b-info"));
    return '<span class="badge ' + cls + '" title="' + esc(order.statusReason || "") + '">' + esc(order.status || "—") + "</span>";
  }

  /* ---------------- run info ---------------- */
  function updateRunInfo() {
    var el = document.getElementById("runInfo");
    if (!model) { el.textContent = "هنوز فایلی بارگذاری نشده است"; return; }
    var now = new Date();
    var stamp = settings.faDigits ? U.faDigits(pad2(now.getHours()) + ":" + pad2(now.getMinutes())) : pad2(now.getHours()) + ":" + pad2(now.getMinutes());
    el.textContent = "آخرین بارگذاری " + D.jalaliStr(D.todayJalali()) + " " + stamp +
      " — " + num(model.stats.orders) + " سفارش، " + num(model.stats.deliveries) + " فرم ۶۷";
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /* ---------------- upload view ---------------- */
  function renderUpload(parsed) {
    var list = document.getElementById("checklist");
    var cards = document.getElementById("uploadCards");
    if (parsed) lastParsed = parsed;
    /* a redraw after a settings change passes nothing: keep the last read state,
       so the two file rows do not turn yellow */
    parsed = lastParsed;
    if (!model) {
      list.innerHTML = "";
      cards.innerHTML = "";
      return;
    }
    var s = model.stats;
    list.innerHTML = [
      '<div class="chkitem ' + (parsed && parsed.f23 && parsed.f23.header ? "ok" : "warn") + '">' +
        '<span class="dot"></span><span>فرم ۲۳ — ۴ شیت</span><span class="tail">' +
        num(s.orders) + " سفارش / " + num(s.orderLines) + " سطر</span></div>",
      '<div class="chkitem ' + (parsed && parsed.f67 && parsed.f67.header ? "ok" : "warn") + '">' +
        '<span class="dot"></span><span>فرم ۶۷ — ۲ شیت</span><span class="tail">' +
        num(s.deliveries) + " فرم / " + num(s.deliveryLines) + " سطر</span></div>",
      '<div class="chkitem ' + (s.withOrderNo ? "ok" : "bad") + '"><span class="dot"></span>' +
        "<span>سفارش‌های دارای شماره پرونده</span><span class=\"tail\">" + num(s.withOrderNo) + " از " + num(s.orders) + "</span></div>",
      '<div class="chkitem ' + (s.ordersWithDelivery ? "ok" : "warn") + '"><span class="dot"></span>' +
        "<span>سفارش‌های دارای تحویل</span><span class=\"tail\">" + num(s.ordersWithDelivery) + "</span></div>"
    ].join("");

    var k = model.kpis;
    var files = model.files.map(function (f) { return f.name; }).join(" + ");
    cards.innerHTML = [
      card("سفارش‌های باز", num(k.openOrders), "وضعیت فعال با باقی‌مانده"),
      card("سطرهای باز", num(k.openLines), "نیازمند پیگیری"),
      card("سطرهای دارای تأخیر", num(k.overdue), "از تاریخ نیاز گذشته", k.overdue ? "alert" : ""),
      card("درصد تحویل کلی", k.fulfillment === null ? "—" : U.pct(k.fulfillment * 100), "بر اساس مقدار، جدا از خدمات"),
      card("تحویل بدون سفارش", num(k.unlinkedForms), num(k.unlinkedLines) + " سطر برداشت از انبار"),
      card("مشکلات داده", num(k.issueCount), "کد مشکل ثبت شد")
    ].join("");
    function card(k2, v, s2, cls) {
      return '<div class="kpi ' + (cls || "") + '"><div class="k">' + esc(k2) + '</div><div class="v">' + v +
        '</div><div class="s">' + esc(s2) + "</div></div>";
    }
    var note = document.createElement("p");
    note.className = "muted small";
    note.textContent = "فایل‌های خوانده‌شده: " + files;
    cards.appendChild(note);
  }

  /* ---------------- report ---------------- */
  function fillSelect(el, values, allLabel, selected) {
    var html = '<option value="">' + esc(allLabel) + "</option>";
    values.forEach(function (v) {
      html += '<option value="' + esc(v) + '"' + (String(v) === String(selected) ? " selected" : "") + ">" +
        esc(settings.faDigits ? U.faDigits(v) : v) + "</option>";
    });
    el.innerHTML = html;
  }

  function refreshFilters() {
    if (!model) return;
    fillSelect(document.getElementById("repYear"), model.years, "همه سال‌ها", state.year);
    fillSelect(document.getElementById("repStatus"), model.statuses, "همه وضعیت‌ها", state.status);
    fillSelect(document.getElementById("dashYear"), model.years, "همه سال‌ها", App.dashboard.state.year);
    fillSelect(document.getElementById("dashUnit"), model.deliveryUnits, "همه واحدها", App.dashboard.state.unit);
  }

  function filteredRows() {
    if (!model) return [];
    var q = U.normalizeFa(state.q);
    return model.reportSorted.filter(function (o) {
      if (state.hideDrafts && o.statusKind === "draft") return false;
      if (state.year && o.year !== +state.year) return false;
      if (state.status && o.status !== state.status) return false;
      if (q && o.search.indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderReport() {
    var table = document.getElementById("repTable");
    var thead = table.tHead, tbody = table.tBodies[0];
    var meta = document.getElementById("repMeta");
    var note = document.getElementById("repLetterNote");
    if (!model) {
      thead.innerHTML = "";
      tbody.innerHTML = '<tr><td class="empty">هنوز فایلی بارگذاری نشده است. از تب «بارگذاری» شروع کنید.</td></tr>';
      meta.innerHTML = "";
      if (note) { note.hidden = true; note.innerHTML = ""; }
      document.getElementById("repPager").innerHTML = "";
      return;
    }
    var headers = I.reportHeaders.slice();
    if (state.analysis) headers = headers.concat(I.analysisHeaders);

    thead.innerHTML = "<tr>" + headers.map(function (h, i) {
      var extra = "";
      if (i === 1 || i === 7 || i === 9 || i === 13 || i === 16) extra = ' class="num"';
      return "<th" + extra + ">" + esc(h) + "</th>";
    }).join("") + "</tr>";

    var rows = filteredRows();
    var pages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    if (state.page >= pages) state.page = pages - 1;
    if (state.page < 0) state.page = 0;
    var start = state.page * state.pageSize;
    var slice = rows.slice(start, start + state.pageSize);

    var html = slice.map(function (o, idx) {
      var tds = [];
      for (var c = 0; c < I.reportHeaders.length; c++) {
        tds.push(cellHtml(o, c));
      }
      if (state.analysis) {
        for (var a = 0; a < I.analysisHeaders.length; a++) {
          tds.push('<td class="num">' + esc(o.analysis[a] || "") + "</td>");
        }
      }
      return '<tr data-idx="' + (start + idx) + '">' + tds.join("") + "</tr>";
    }).join("");

    tbody.innerHTML = html || '<tr><td class="empty" colspan="' + headers.length + '">با این فیلترها سطری پیدا نشد.</td></tr>';
    tbody.onclick = function (ev) {
      var tr = ev.target.closest("tr[data-idx]");
      if (!tr) return;
      var o = rows[+tr.getAttribute("data-idx")];
      if (o) openDrawer(o);
    };

    meta.innerHTML = [
      "<span>" + num(rows.length) + " سفارش از " + num(model.reportSorted.length) + "</span>",
      "<span>پیش‌نویس‌ها " + (state.hideDrafts ? "پنهان" : "نمایش داده شده") + "</span>",
      "<span>شماره سفارش‌دار: " + num(model.stats.withOrderNo) + "</span>",
      "<span>سطرهای سفارش: " + num(model.stats.orderLines) + "</span>"
    ].join("");

    /* column 1 «شماره نامه» has no source column in the two exports: say so here,
       and show how many rows already carry a number typed by hand. */
    if (note) {
      var filled = 0;
      for (var fi = 0; fi < model.reportSorted.length; fi++) {
        if (model.reportSorted[fi].report[0]) filled++;
      }
      note.hidden = false;
      note.innerHTML = "<strong>ستون «شماره نامه»:</strong> در فایل‌های خروجی فرم ۲۳ و فرم ۶۷ هیچ ستونی برای شماره نامه نیست، پس این ستون از خود فایل پر نمی‌شود. " +
        "روی هر سطر کلیک کنید و شماره را در کادر «شماره نامه» بنویسید. شماره در همین مرورگر ذخیره می‌شود: پس از بارگذاری دوباره همان‌جا می‌ماند و در فایل اکسل دانلودی هم می‌آید. " +
        "<br>پرشده: " + num(filled) + " از " + num(model.reportSorted.length) + " سطر";
    }

    renderPager(rows.length, pages, start);
  }

  function cellHtml(o, c) {
    switch (c) {
      case 0:
        return td("letter", esc(o.report[0] || "—"), o.reportMeta[0].title);
      case 1:
        return '<td class="num"><strong>' + esc(o.report[1]) + "</strong></td>";
      case 2:
        return td("unit", esc(o.report[2] || ""), o.reportMeta[2].title);
      case 3:
        return td("", esc(o.report[3] || ""), o.reportMeta[3].title);
      case 4:
        return td("", esc(o.report[4] || ""), o.reportMeta[4].title);
      case 5:
        return '<td><div class="wrap2" title="' + esc(o.report[5]) + '">' + esc(o.report[5] || "") + "</div></td>";
      case 6:
        return '<td class="num">' + esc(displayJalali(o.createDate, o.report[6])) + "</td>";
      case 7:
        return '<td class="num">' + statusBadge(o) + "</td>";
      case 8:
        return '<td class="num" title="' + esc(o.qty67.title) + '">' + esc(o.report[8] || "") +
          (o.qty67.mixed ? ' <span class="badge b-warn">چند واحد</span>' : "") + "</td>";
      case 9:
        return '<td class="num" title="' + esc(o.qty23.title) + '">' + esc(o.report[9] || "") + "</td>";
      case 10:
        return td("mono", esc(o.report[10] || ""), "فرم‌های ۶۷ وابسته");
      case 11:
        return '<td><div class="wrap2" title="' + esc(o.report[11]) + '">' + esc(o.report[11] || "") + "</div></td>";
      case 12:
        return '<td><div class="wrap2" title="' + esc(o.report[12]) + '">' + esc(o.report[12] || "") + "</div></td>";
      case 13:
        return td("mono", esc(o.report[13] || ""), o.reportMeta[13].title);
      case 14:
        return '<td class="num">' + esc(o.report[14] || "") + "</td>";
      case 15:
        return '<td class="num mono">' + esc(o.report[15] || "") + "</td>";
      case 16:
        return '<td class="num">' + esc(settings.faDigits ? U.faDigits(o.report[16]) : o.report[16]) + "</td>";
      default:
        return "<td></td>";
    }
    function td(cls, inner, title) {
      return '<td class="' + cls + '" title="' + esc(title || "") + '">' + inner + "</td>";
    }
  }

  function displayJalali(date, fallback) {
    if (!date) return fallback || "";
    var s = D.jalaliStr(date);
    if (settings.gregorian) return s + " · " + D.gregStr(date);
    return s;
  }

  function renderPager(total, pages, start) {
    var pager = document.getElementById("repPager");
    if (!model) { pager.innerHTML = ""; return; }
    var end = Math.min(start + state.pageSize, total);
    pager.innerHTML =
      '<button class="ghost" ' + (state.page === 0 ? "disabled" : "") + ' id="pgPrev">قبلی</button>' +
      "<span>سطر " + num(start + 1) + " تا " + num(end) + " از " + num(total) + " · صفحه " +
      num(state.page + 1) + " از " + num(pages) + "</span>" +
      '<button class="ghost" ' + (state.page >= pages - 1 ? "disabled" : "") + ' id="pgNext">بعدی</button>';
    var prev = document.getElementById("pgPrev"), next = document.getElementById("pgNext");
    if (prev) prev.onclick = function () { state.page--; renderReport(); window.scrollTo({ top: 0, behavior: "smooth" }); };
    if (next) next.onclick = function () { state.page++; renderReport(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  }

  /* ---------------- drawer ---------------- */
  function openDrawer(o) {
    var body = document.getElementById("drawerBody");
    document.getElementById("drawerTitle").textContent = "سفارش " + o.formNumber + (o.orderNo ? " · " + o.source + "-" + o.orderNo : "");

    var totalOrdered = 0, totalDelivered = 0, totalInProgress = 0, remaining = 0;
    o.lines.forEach(function (l) {
      totalOrdered += l.qty || 0;
      totalDelivered += l.delivered || 0;
      totalInProgress += l.inProgress || 0;
      remaining += l.remaining || 0;
    });

    var parts = [];
    parts.push('<div class="statrow">' +
      '<div class="stat">مقدار سفارش <b>' + num(totalOrdered) + "</b></div>" +
      '<div class="stat">تحویل‌شده <b>' + num(totalDelivered) + "</b></div>" +
      '<div class="stat">در جریان <b>' + num(totalInProgress) + "</b></div>" +
      '<div class="stat">باقی‌مانده <b>' + num(remaining) + "</b></div>" +
      '<div class="stat">وضعیت ' + stateBadge(o.state) + "</div>" +
      "</div>");

    parts.push('<dl class="kv">');
    kv("شماره فرم", o.formNumber);
    kv("شماره سفارش", o.orderNo ? o.source + "-" + o.orderNo : "— (پرونده صادر نشده)");
    kv("وضعیت", o.status + (o.statusReason ? " · در دست: " + o.statusReason : ""));
    kv("تاریخ ایجاد", o.createDate ? D.jalaliStr(o.createDate) + " · " + D.gregStr(o.createDate) : "—");
    kv("تاریخ تایید نهایی", o.acceptDate ? D.jalaliStr(o.acceptDate) + " · " + D.gregStr(o.acceptDate) : "—");
    kv("تاریخ نیاز", o.needDate ? D.jalaliStr(o.needDate) : "—");
    kv("واحد / جهت استفاده", o.unit || "—");
    kv("متقاضی", o.applicantName + (o.applicantTitle ? " · " + o.applicantTitle : ""));
    kv("ایجادکننده", o.creator || "—");
    kv("شرح", o.purpose || "—");
    kv("کارشناس خرید", o.buyer || "—");
    kv("سطح خرید", o.purchaseLevel || "—");
    kv("فوریت", o.urgency || "—");
    kv("فروشنده", o.vendor || "—");
    kv("روند خرید ادامه دارد", o.continuePurchase || "—");
    parts.push("</dl>");

    parts.push('<h3>شماره نامه</h3><p class="muted small">در فایل‌های خروجی ستونی برای شماره نامه وجود ندارد. اگر می‌دانید، همین‌جا وارد کنید تا در گزارش و خروجی بیاید. با بارگذاری دوباره هم پاک نمی‌شود.</p>');
    parts.push('<input id="letterInput" type="text" placeholder="مثال: 626263" value="' + esc(o.letterNo || "") +
      '" style="padding:6px 10px;border:1px solid var(--line-strong);border-radius:8px;font-family:inherit;margin-top:6px">' +
      ' <button class="ghost" id="letterSave">ذخیره</button>');

    /* lines */
    parts.push("<h3>سطرهای سفارش (" + num(o.lines.length) + ")</h3>");
    if (!o.lines.length) {
      parts.push('<p class="muted">این فرم سطر کالایی ندارد.</p>');
    } else {
      parts.push('<div class="tablebox short"><table class="grid small"><thead><tr>' +
        "<th>سطر</th><th>شرح</th><th class=\"num\">مقدار</th><th>واحد</th><th>MESC</th>" +
        "<th class=\"num\">تحویل</th><th>وضعیت</th><th>فرم ۶۷</th></tr></thead><tbody>" +
        o.lines.map(function (l) {
          var mesc = l.mesc ? (l.mescIsPseudo
            ? '<span class="badge b-idle" title="کد موقت سامانه برای این سطر">' + esc(l.mesc) + "</span>"
            : '<span class="mono">' + esc(l.mesc) + "</span>") : '<span class="muted">—</span>';
          var f67 = U.uniq(l.links.filter(function (x) { return x.statusKind === "final"; })
            .map(function (x) { return x.formNumber; })).join(" , ");
          return "<tr>" +
            '<td class="num">' + esc(l.lineNo) + "</td>" +
            '<td><div class="wrap2" title="' + esc(l.desc) + '">' + esc(l.desc || "—") + "</div>" +
            (l.isService ? ' <span class="badge b-idle">خدمات</span>' : "") + "</td>" +
            '<td class="num">' + (l.qty === null ? "—" : num(l.qty)) + "</td>" +
            "<td>" + esc(l.unit || "—") + "</td>" +
            "<td>" + mesc + "</td>" +
            '<td class="num">' + num(l.delivered || 0) + "</td>" +
            '<td class="num">' + stateBadge(l.state) + "</td>" +
            '<td class="mono">' + esc(f67) + "</td>" +
            "</tr>";
        }).join("") + "</tbody></table></div>");
    }

    /* deliveries */
    var dforms = [];
    var seenD = {};
    o.lines.forEach(function (l) {
      l.links.forEach(function (dl) {
        if (!seenD[dl.formNumber]) { seenD[dl.formNumber] = 1; dforms.push(dl.delivery); }
      });
    });
    parts.push("<h3>فرم‌های ۶۷ مرتبط (" + num(dforms.length) + ")</h3>");
    if (!dforms.length) {
      parts.push('<p class="muted">هنوز تحویلی برای این سفارش ثبت نشده است (یا سفارش قدیمی‌تر از خروجی فرم ۶۷ است).</p>');
    } else {
      parts.push('<div class="tablebox short"><table class="grid small"><thead><tr>' +
        "<th>فرم ۶۷</th><th>وضعیت</th><th>تاریخ تایید</th><th>واحد گیرنده</th><th>تحویل گیرنده</th><th>توضیح</th></tr></thead><tbody>" +
        dforms.map(function (d) {
          var dt = d.acceptDate || d.applyDate;
          return "<tr>" + '<td class="mono">' + esc(d.formNumber) + "</td>" +
            "<td>" + esc(d.status) + "</td>" +
            '<td class="num">' + (dt ? esc(D.jalaliStr(dt)) : "—") + "</td>" +
            "<td>" + esc(d.unit || "—") + "</td>" +
            "<td>" + esc(d.receiver || "—") + "</td>" +
            '<td><div class="wrap2">' + esc(U.truncate(d.note, 120)) + "</div></td>" +
            "</tr>";
        }).join("") + "</tbody></table></div>");
    }

    /* data notes for this order */
    var notes = [];
    o.lines.forEach(function (l) {
      if (l.unitMismatch) notes.push("سطر " + l.lineNo + ": واحد سفارش و تحویل یکسان نیست.");
    });
    if (!o.orderNo) notes.push("این فرم شماره پرونده ندارد، پس در «در انتظار پرونده» است و به هیچ تحویلی وصل نمی‌شود.");
    if (o.statusKind === "cancelled") notes.push("این فرم لغو یا ابطال شده است.");
    if (notes.length) {
      parts.push('<h3>یادداشت‌های داده</h3><ul class="muted small">' +
        notes.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>");
    }

    body.innerHTML = parts.join("");
    document.getElementById("drawer").hidden = false;
    document.getElementById("drawerBack").hidden = false;

    var saveBtn = document.getElementById("letterSave");
    if (saveBtn) {
      saveBtn.onclick = function () {
        var val = (document.getElementById("letterInput").value || "").trim();
        o.letterNo = val;
        o.report[0] = val;
        if (o.orderNo) {
          if (val) letters[o.orderNo] = val; else delete letters[o.orderNo];
        }
        App.store.set("letters", letters);
        o.search = App.model.searchText(o); /* the new letter number must be findable */
        renderReport();
        toast("شماره نامه ذخیره شد.");
      };
    }
    function kv(k, v) { parts.push("<dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd>"); }
  }

  function closeDrawer() {
    document.getElementById("drawer").hidden = true;
    document.getElementById("drawerBack").hidden = true;
  }

  /* ---------------- data quality ---------------- */
  function renderQuality() {
    var el = document.getElementById("qualityBody");
    if (!model) {
      el.innerHTML = '<div class="hero"><h2>هنوز داده‌ای نیست</h2><p class="muted">دو فایل اکسل را در تب «بارگذاری» رها کنید.</p></div>';
      return;
    }
    var s = model.stats, l = model.linkStats;
    var q = U.normalizeFa(document.getElementById("qSearch").value || "");
    var parts = [];

    parts.push('<div class="kpis">' +
      kpi("سفارش‌ها", num(s.orders), num(s.formsWithItems) + " با سطر کالا") +
      kpi("بدون شماره پرونده", num(s.pendingOrderNo), "در انتظار پرونده") +
      kpi("سطرهای سفارش", num(s.orderLines), num(s.noMesc) + " بدون MESC") +
      kpi("فرم‌های ۶۷", num(s.deliveries), num(s.deliveriesFinal) + " تایید نهایی") +
      kpi("اتصال دقیق", num(l.exact), "شماره سفارش + شماره سطر") +
      kpi("اتصال با MESC", num(l.mesc), "بدون شماره سطر") +
      kpi("اتصال با شرح", num(l.desc), "اطمینان کم — بازبینی کنید") +
      kpi("سفارش یافت نشد", num(l.orderNotFound), "شماره سفارش در فرم ۲۳ نیست") +
      kpi("بدون شماره سفارش", num(l.unlinked), "برداشت از انبار") +
      kpi("ناسازگاری واحد", num(s.unitMismatch), "باقی‌مانده محاسبه نشد") +
      "</div>");

    var codes = Object.keys(model.issues).filter(function (c) {
      if (!q) return true;
      return U.normalizeFa((App.i18n.issues[c] || "") + " " + c).indexOf(q) !== -1;
    }).sort(function (a, b) { return model.issues[b].count - model.issues[a].count; });

    parts.push("<h3 style=\"margin:14px 0 8px\">مشکلات و نکته‌های داده</h3>");
    if (!codes.length) parts.push('<div class="panel muted">موردی نیست.</div>');
    codes.forEach(function (code) {
      var it = model.issues[code];
      var cls = it.severity === "bad" ? "b-bad" : (it.severity === "warn" ? "b-warn" : "b-idle");
      parts.push('<div class="qgroup"><div class="qhead">' +
        badge(App.i18n.issues[code] || code, cls) +
        '<span class="code">' + esc(code) + "</span>" +
        '<span class="count">' + num(it.count) + "</span></div>" +
        '<div class="qlines">' + it.samples.map(function (x) {
          return '<div class="qline"><span class="mono">' + esc(x) + "</span><span></span></div>";
        }).join("") + "</div></div>");
    });

    if (Object.keys(model.unknownStatuses).length) {
      parts.push("<h3 style=\"margin:14px 0 8px\">وضعیت‌های ناشناخته</h3><div class=\"panel\">" +
        Object.keys(model.unknownStatuses).map(function (k2) {
          return "<div>" + esc(k2) + " — " + num(model.unknownStatuses[k2]) + " ردیف</div>";
        }).join("") + "</div>");
    }

    if (model.warnings && model.warnings.length) {
      parts.push("<h3 style=\"margin:14px 0 8px\">هشدارهای خواندن فایل</h3><div class=\"panel\">" +
        model.warnings.map(function (w) { return "<div class=\"small\">" + esc(w) + "</div>"; }).join("") + "</div>");
    }

    el.innerHTML = parts.join("");

    function kpi(k, v, s2) {
      return '<div class="kpi"><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div><div class="s">' + esc(s2) + "</div></div>";
    }
  }

  /* ---------------- toast + overlay ---------------- */
  var toastEl = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  }

  function showOverlay(text) {
    document.getElementById("overlayText").textContent = text || "در حال پردازش…";
    document.getElementById("overlay").hidden = false;
  }
  function hideOverlay() {
    document.getElementById("overlay").hidden = true;
  }

  /* ---------------- wiring ---------------- */
  function applySettings() {
    document.getElementById("setFaDigits").checked = !!settings.faDigits;
    document.getElementById("setGregorian").checked = !!settings.gregorian;
  }

  function bind() {
    document.getElementById("repSearch").oninput = function (e) { state.q = e.target.value; state.page = 0; renderReport(); };
    document.getElementById("repYear").onchange = function (e) { state.year = e.target.value; state.page = 0; renderReport(); };
    document.getElementById("repStatus").onchange = function (e) { state.status = e.target.value; state.page = 0; renderReport(); };
    document.getElementById("repHideDrafts").onchange = function (e) { state.hideDrafts = e.target.checked; state.page = 0; renderReport(); };
    document.getElementById("repAnalysis").onchange = function (e) { state.analysis = e.target.checked; renderReport(); };
    document.getElementById("repPageSize").onchange = function (e) { state.pageSize = +e.target.value; state.page = 0; renderReport(); };
    document.getElementById("repHideDrafts").checked = state.hideDrafts;
    document.getElementById("repPageSize").value = String(state.pageSize);

    document.getElementById("qSearch").oninput = function () { renderQuality(); };
    document.getElementById("drawerClose").onclick = closeDrawer;
    document.getElementById("drawerBack").onclick = closeDrawer;

    document.getElementById("btnExport").onclick = function () {
      if (!model) { toast("اول فایل‌ها را بارگذاری کنید."); return; }
      var name = App.exportxlsx.download(model);
      toast("فایل ساخته شد: " + name);
    };
    document.getElementById("btnPrint").onclick = function () { window.print(); };

    /* settings */
    document.getElementById("btnSettings").onclick = function () {
      applySettings();
      document.getElementById("settingsDlg").showModal();
    };
    document.getElementById("setFaDigits").onchange = function (e) {
      settings.faDigits = e.target.checked;
      App.store.set("settings", settings);
      refreshFilters(); renderReport(); renderUpload(); renderQuality(); App.dashboard.render(model);
      updateRunInfo();
    };
    document.getElementById("setGregorian").onchange = function (e) {
      settings.gregorian = e.target.checked;
      App.store.set("settings", settings);
      renderReport();
    };
    document.getElementById("btnBackup").onclick = async function () {
      var data = await App.store.all();
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "backup-orders-app.json";
      a.click();
      URL.revokeObjectURL(a.href);
    };
    document.getElementById("restoreInput").onchange = function (e) {
      var f = e.target.files[0];
      e.target.value = ""; /* so the same backup file can be chosen twice */
      if (!f) return;
      var fr = new FileReader();
      fr.onload = async function () {
        try {
          var data = JSON.parse(fr.result);
          await App.store.replaceAll(data);
          await App.main.loadLocal();
          toast("پشتیبان بازگردانی شد.");
          refreshFilters(); renderReport();
        } catch (err) {
          toast("فایل پشتیبان معتبر نیست.");
        }
      };
      fr.readAsText(f);
    };
    document.getElementById("btnWipe").onclick = async function () {
      if (!confirm("همه داده‌های ذخیره‌شده در این دستگاه پاک شود؟ (فایل‌های اکسل شما دست‌نخورده می‌مانند)")) return;
      await App.store.wipe();
      letters = {};
      settings = { faDigits: false, gregorian: false };
      toast("داده‌های دستگاه پاک شد.");
      applySettings();
    };
  }

  return {
    bind: bind,
    setModel: function (m) { model = m; refreshFilters(); renderReport(); renderQuality(); renderUpload(null); updateRunInfo(); if (App.dashboard) App.dashboard.render(m); },
    getModel: function () { return model; },
    getSettings: function () { return settings; },
    setSettings: function (s) { settings = s; },
    getLetters: function () { return letters; },
    setLetters: function (l) { letters = l || {}; },
    renderReport: renderReport,
    renderQuality: renderQuality,
    renderUpload: renderUpload,
    refreshFilters: refreshFilters,
    updateRunInfo: updateRunInfo,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    toast: toast,
    showOverlay: showOverlay,
    hideOverlay: hideOverlay
  };
})();
