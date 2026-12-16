/* Report table, upload panel, detail drawer and data-quality page. */
var App = App || {};

App.ui = (function () {
  "use strict";
  var U = App.util;
  var I = App.i18n;
  var D = App.dates;

  var model = null;
  var lastParsed = null;
  var DEFAULT_SETTINGS = { faDigits: false, gregorian: false, theme: "light" };
  var settings = { faDigits: false, gregorian: false, theme: "light" };
  var letters = {};
  var state = { q: "", year: "", month: "", status: [], applicant: [], manager: [], unitHead: [], dept: [], hideDrafts: true, page: 0, pageSize: 100 };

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
    return '<span class="badge ' + cls + '" title="' + esc(order.statusReason || "") + '">' + esc(order.status || "") + "</span>";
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

  /* ---------------- upload slots (one button for Form 23, one for Form 67) ---------------- */
  var slots = { f23: null, f67: null };
  function setSlot(kind, info) {
    slots[kind] = info || null;
    var p = kind === "f23" ? "23" : "67";
    var nameEl = document.getElementById("fileName" + p);
    var stEl = document.getElementById("upStatus" + p);
    if (!nameEl || !stEl) return;
    var it = slots[kind];
    nameEl.textContent = it && it.name ? it.name : "فایلی انتخاب نشده است";
    nameEl.className = "upname" + (it && it.name ? " has" : "");
    if (!it) { stEl.textContent = "در انتظار انتخاب فایل"; stEl.className = "upstatus muted small"; }
    else {
      stEl.textContent = it.text || "";
      stEl.className = "upstatus small " + (it.state === "bad" ? "bad" : (it.state === "ok" ? "ok" : "muted"));
    }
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

  /* ---------------- searchable multi-select picker ---------------- */
  var pickers = {};
  function fmtOptLabel(s) {
    return settings.faDigits ? U.faDigits(s) : s;
  }

  function makePicker(el) {
    var field = el.getAttribute("data-field") || "";
    var allLabel = el.getAttribute("data-all") || "همه";
    var ph = el.getAttribute("data-ph") || "تایپ کنید…";
    el.innerHTML =
      '<div class="pk-control">' +
        '<input type="text" class="pk-input" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-label="' + esc(allLabel) + '" placeholder="' + esc(ph) + '" title="' + esc(allLabel) + ' — برای چند انتخاب، چند مورد را بزنید">' +
        '<span class="pk-arrow" aria-hidden="true">▾</span>' +
      '</div>' +
      '<div class="pk-chips"></div>' +
      '<div class="pk-menu" role="listbox" aria-multiselectable="true" hidden></div>';
    var input = el.querySelector(".pk-input");
    var menu = el.querySelector(".pk-menu");
    var chips = el.querySelector(".pk-chips");
    var opts = [];
    var byValue = {};
    var selected = [];
    var visible = [];
    var active = -1;
    var query = "";

    function labelOf(v) { return byValue[v] ? byValue[v].label : v; }
    function isOpen() { return !menu.hidden; }
    function open() {
      Object.keys(pickers).forEach(function (k) { if (pickers[k] !== api) pickers[k].close(); });
      menu.hidden = false;
      el.classList.add("open");
      input.setAttribute("aria-expanded", "true");
    }
    function close() {
      menu.hidden = true;
      el.classList.remove("open");
      input.setAttribute("aria-expanded", "false");
      query = "";
      input.value = "";
      active = -1;
    }
    function changed() {
      if (App.ui && App.ui.onFilterChange) App.ui.onFilterChange(field, selected.slice());
    }
    function renderChips() {
      el.classList.toggle("has-sel", selected.length > 0);
      chips.innerHTML = selected.map(function (v) {
        return '<span class="pk-chip" title="' + esc(labelOf(v)) + '"><span class="pk-chip-t">' + esc(fmtOptLabel(labelOf(v))) + '</span>' +
          '<button type="button" class="pk-x" data-v="' + esc(v) + '" aria-label="حذف">×</button></span>';
      }).join("");
    }
    function renderMenu() {
      var q = U.normalizeFa(query);
      visible = opts.filter(function (o) { return !q || U.normalizeFa(o.label).indexOf(q) !== -1; });
      if (active >= visible.length) active = visible.length - 1;
      var html = "";
      if (!q) {
        html += '<div class="pk-opt pk-all' + (selected.length === 0 ? " sel" : "") + '" role="option" data-all="1">' +
          '<span class="pk-mark">' + (selected.length === 0 ? "✓" : "") + '</span><span class="pk-lab">' + esc(allLabel) + "</span></div>";
      }
      if (!visible.length) {
        html += '<div class="pk-empty">موردی پیدا نشد</div>';
      } else {
        html += visible.map(function (o, i) {
          var sel = selected.indexOf(o.value) !== -1;
          return '<div class="pk-opt' + (sel ? " sel" : "") + (i === active ? " active" : "") + '" role="option" aria-selected="' + sel + '" data-i="' + i + '">' +
            '<span class="pk-mark">' + (sel ? "✓" : "") + '</span><span class="pk-lab">' + esc(fmtOptLabel(o.label)) + "</span>" +
            (o.count ? '<span class="pk-count">' + num(o.count) + "</span>" : "") + "</div>";
        }).join("");
      }
      menu.innerHTML = html;
      if (active >= 0) {
        var a = menu.querySelector(".pk-opt.active");
        if (a && a.scrollIntoView) a.scrollIntoView({ block: "nearest" });
      }
    }
    function toggle(v) {
      var i = selected.indexOf(v);
      if (i === -1) selected.push(v); else selected.splice(i, 1);
      /* after a pick, clear the typed text so the whole list is visible again */
      query = "";
      input.value = "";
      active = -1;
      renderChips();
      renderMenu();
      changed();
    }
    function removeValue(v) {
      var i = selected.indexOf(v);
      if (i === -1) return;
      selected.splice(i, 1);
      renderChips();
      renderMenu();
      changed();
    }

    /* keep the focus in the input while the user clicks an option or a chip,
       but let the menu scrollbar work normally */
    menu.addEventListener("mousedown", function (e) { if (e.target.closest(".pk-opt")) e.preventDefault(); });
    chips.addEventListener("mousedown", function (e) { if (e.target.closest(".pk-x")) e.preventDefault(); });
    menu.addEventListener("click", function (e) {
      if (e.target.closest(".pk-all")) {
        if (selected.length) {
          selected = [];
          renderChips();
          changed();
        }
        renderMenu();
        input.focus();
        return;
      }
      var row = e.target.closest(".pk-opt[data-i]");
      if (!row) return;
      var o = visible[+row.getAttribute("data-i")];
      if (o) toggle(o.value);
      input.focus();
    });
    chips.addEventListener("click", function (e) {
      var b = e.target.closest(".pk-x");
      if (b) removeValue(b.getAttribute("data-v"));
    });
    input.addEventListener("focus", function () { open(); renderMenu(); });
    input.addEventListener("click", function () { open(); renderMenu(); });
    input.addEventListener("blur", function () {
      /* close when focus leaves the whole control (Tab, click on empty space) */
      setTimeout(function () {
        if (isOpen() && !el.contains(document.activeElement)) close();
      }, 0);
    });
    input.addEventListener("input", function () {
      query = input.value;
      active = 0;
      open();
      renderMenu();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!isOpen()) { open(); renderMenu(); }
        if (visible.length) active = Math.min(active + 1, visible.length - 1);
        renderMenu();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        active = Math.max(active - 1, 0);
        renderMenu();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!isOpen()) { open(); renderMenu(); return; }
        if (active >= 0 && visible[active]) toggle(visible[active].value);
        else if (visible.length === 1) toggle(visible[0].value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
        input.blur();
      } else if (e.key === "Backspace" && !input.value && selected.length) {
        removeValue(selected[selected.length - 1]);
      }
    });
    document.addEventListener("mousedown", function (e) {
      if (isOpen() && !el.contains(e.target)) close();
    });

    var api = {
      field: field,
      close: close,
      setData: function (options, selectedValues) {
        opts = options || [];
        byValue = {};
        opts.forEach(function (o) { byValue[o.value] = o; });
        selected = (selectedValues || []).filter(function (v) { return !!byValue[v]; });
        renderChips();
        if (isOpen()) renderMenu();
      }
    };
    return api;
  }

  function initPickers() {
    ["repStatus", "repApplicant", "repManager", "repUnitHead", "repDept"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) pickers[el.getAttribute("data-field")] = makePicker(el);
    });
  }

  function syncPicker(field, options) {
    var pk = pickers[field];
    if (!pk) return;
    var set = {};
    (options || []).forEach(function (o) { set[o.value] = 1; });
    /* a selection that no longer exists at this time is removed */
    state[field] = (state[field] || []).filter(function (v) { return !!set[v]; });
    pk.setData(options || [], state[field]);
  }

  /* the dept filter starts with this department selected, when the data has it */
  var DEFAULT_DEPT = "خدمات فنی";
  function defaultDeptValues(m) {
    if (!m || !m.filterValues) return [];
    var want = App.model.titleKey(DEFAULT_DEPT);
    var hit = (m.filterValues.dept || []).filter(function (l) { return App.model.titleKey(l) === want; })[0];
    return hit ? [App.model.titleKey(hit)] : [];
  }

  function fillMonths() {
    var el = document.getElementById("repMonth");
    if (!el || !model) return;
    var by = model.monthsByYear || {};
    var months = state.year ? (by[state.year] || []) : (model.months || []);
    if (state.month && months.indexOf(+state.month) === -1) state.month = "";
    var html = '<option value="">همه ماه‌ها</option>';
    months.forEach(function (m) {
      var lbl = I.monthNames[m - 1] || String(m);
      html += '<option value="' + m + '"' + (String(m) === String(state.month) ? " selected" : "") + ">" + esc(lbl) + "</option>";
    });
    el.innerHTML = html;
  }

  function refreshFilters() {
    if (!model) return;
    fillSelect(document.getElementById("repYear"), model.years, "همه سال‌ها", state.year);
    fillMonths();
    /* the lists of people, roles and titles belong to the chosen time */
    var opts = App.model.filterOptions(model, state.year, state.month);
    syncPicker("status", opts.status);
    syncPicker("applicant", opts.applicant);
    syncPicker("manager", opts.manager);
    syncPicker("unitHead", opts.unitHead);
    syncPicker("dept", opts.dept);
    fillSelect(document.getElementById("dashYear"), model.years, "همه سال‌ها", App.dashboard.state.year);
    fillSelect(document.getElementById("dashUnit"), model.deliveryUnits, "همه واحدها", App.dashboard.state.unit);
  }

  function filteredRows() {
    if (!model) return [];
    var f = {
      q: U.normalizeFa(state.q),
      year: state.year,
      month: state.month,
      status: state.status,
      applicant: state.applicant,
      manager: state.manager,
      unitHead: state.unitHead,
      dept: state.dept,
      hideDrafts: state.hideDrafts
    };
    return model.reportSorted.filter(function (o) { return App.model.matches(o, f); });
  }

  function renderReport() {
    var table = document.getElementById("repTable");
    var thead = table.tHead, tbody = table.tBodies[0];
    var meta = document.getElementById("repMeta");
    var note = document.getElementById("repLetterNote");
        var toolbar = document.querySelector("#view-report .toolbar");
    if (toolbar) toolbar.hidden = !model;
    if (!model) {
      thead.innerHTML = "";
      tbody.innerHTML = '<tr><td class="empty">هنوز فایلی بارگذاری نشده است. فایل‌های فرم ۲۳ و فرم ۶۷ را بارگذاری کنید.' +
        '<div style="margin-top:10px"><button type="button" class="primary" id="emptyGoUpload">رفتن به بارگذاری</button></div></td></tr>';
      meta.innerHTML = "";
      if (note) { note.hidden = true; note.innerHTML = ""; }
      document.getElementById("repPager").innerHTML = "";
      return;
    }
    var headers = I.reportHeaders.slice();

    thead.innerHTML = "<tr>" + headers.map(function (h, i) {
      var extra = i === 2 ? ' class="num"' : "";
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
      return '<tr data-idx="' + (start + idx) + '">' + tds.join("") + "</tr>";
    }).join("");

    tbody.innerHTML = html || '<tr><td class="empty" colspan="' + headers.length + '">با این فیلترها سطری پیدا نشد.</td></tr>';
    tbody.onclick = function (ev) {
      if (ev.target.closest("#emptyGoUpload")) {
        if (App.main && App.main.go) App.main.go("upload");
        return;
      }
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

    /* explain where شماره نامه comes from and how many rows carry one */
    if (note) {
      var filled = 0;
      for (var fi = 0; fi < model.reportSorted.length; fi++) {
        if (model.reportSorted[fi].report[1]) filled++;
      }
      note.hidden = false;
      note.innerHTML = "<strong>ستون «شماره نامه»:</strong> از متن ستون jahatestefadeh (R) خوانده می‌شود و اگر آنجا نبود از tozihat2 (S)؛ " +
        "مثلاً «به شماره نامه686433» می‌شود 686433. اگر شماره‌ای در متن نباشد، خانه خالی می‌ماند. " +
        "می‌توانید در جزئیات هر سطر شماره را دستی هم وارد کنید؛ در همین مرورگر می‌ماند و در فایل اکسل دانلودی می‌آید. " +
        "<br>پرشده: " + num(filled) + " از " + num(model.reportSorted.length) + " سطر";
    }

    renderPager(rows.length, pages, start);
  }

  /* the 10 report columns; a missing value stays an empty cell, never a dash */
  function cellHtml(o, c) {
    switch (c) {
      case 0:
        return '<td class="num"><strong>' + esc(o.report[0] || "") + "</strong></td>";
      case 1:
        return td("mono", esc(o.report[1] || ""), o.reportMeta[1].title);
      case 2:
        return '<td class="num">' + esc(displayJalali(o.createDate, o.report[2])) + "</td>";
      case 3:
        return td("", esc(o.report[3] || ""), o.reportMeta[3].title);
      case 4:
        return '<td><div class="wrap2" title="' + esc(o.report[4] || "") + '">' + esc(o.report[4] || "") + "</div></td>";
      case 5:
        return '<td><div class="wrap5" title="' + esc(o.report[5] || "") + '">' + esc(o.report[5] || "") + "</div></td>";
      case 6:
        return "<td>" + statusBadge(o) + "</td>";
      case 7:
        return td("mono", esc(o.report[7] || ""), o.reportMeta[7].title);
      case 8:
        return td("mono", esc(o.report[8] || ""), o.reportMeta[8].title);
      case 9:
        return td("", esc(o.report[9] || ""), o.reportMeta[9].title);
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
    kv("متقاضی", o.applicantLabel || o.applicantRaw || "—");
    kv("متقاضی/نام (Applicant)", o.applicantRaw || "—");
    kv("نام مدیر متقاضی", o.managerName || "—");
    kv("رئیس واحد", o.unitHead || "—");
    kv("متقاضی/اداره", o.applicantDept || "—");
    kv("ایجادکننده", o.creator || "—");
    kv("شرح", o.purpose || "—");
    kv("شرح اقلام (Datagrid1)", o.itemDescs && o.itemDescs.length ? o.itemDescs.join(" , ") : "—");
    kv("کارشناس خرید", o.buyer || "—");
    kv("سطح خرید", o.purchaseLevel || "—");
    kv("فوریت", o.urgency || "—");
    kv("فروشنده", o.vendor || "—");
    kv("روند خرید ادامه دارد", o.continuePurchase || "—");
    parts.push("</dl>");

    parts.push('<h3>شماره نامه</h3><p class="muted small">این شماره از متن jahatestefadeh (R) یا tozihat2 (S) خوانده شده است. اگر درست نیست یا خالی است، همین‌جا بنویسید تا در گزارش و خروجی بیاید. با بارگذاری دوباره هم پاک نمی‌شود.</p>');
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
    var letterInput = document.getElementById("letterInput");
    function saveLetter() {
      if (!letterInput) return;
      var val = (letterInput.value || "").trim();
      o.letterNo = val;
      o.report[1] = val;
      if (o.orderNo) {
        if (val) letters[o.orderNo] = val; else delete letters[o.orderNo];
      } else if (val) {
        toast("این فرم شماره پرونده ندارد؛ شماره نامه فقط تا بارگذاری بعدی نمایش داده می‌شود.");
      }
      App.store.set("letters", letters);
      o.search = App.model.searchText(o); /* the new letter number must be findable */
      renderReport();
      if (o.orderNo || !val) toast("شماره نامه ذخیره شد.");
    }
    if (saveBtn) saveBtn.onclick = saveLetter;
    if (letterInput) {
      letterInput.onkeydown = function (ev) {
        if (ev.key === "Enter") { ev.preventDefault(); saveLetter(); }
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
      el.innerHTML = '<div class="hero"><h2>هنوز داده‌ای نیست</h2><p class="muted">دو فایل اکسل فرم ۲۳ و فرم ۶۷ را در تب «بارگذاری» انتخاب کنید.</p></div>';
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

  /* ---------------- theme + actions ---------------- */
  function applyTheme() {
    var t = settings.theme || "light";
    document.documentElement.setAttribute("data-theme", t);
    var sel = document.getElementById("themeSelect");
    if (sel) sel.value = t;
  }

  /** Print the whole filtered report (all pages), not only the rows on screen. */
  function printReport() {
    if (!model) {
      toast("اول فایل‌های فرم ۲۳ و فرم ۶۷ را بارگذاری کنید.");
      if (App.main && App.main.go) App.main.go("upload");
      return;
    }
    if (App.main && App.main.go) App.main.go("report");
    var rows = filteredRows();
    var head = document.getElementById("printHead");
    if (head) {
      head.innerHTML = '<div class="ptitle">گزارش سفارشات — فرم ۲۳ و فرم ۶۷</div>' +
        '<div class="pmeta">تاریخ چاپ: ' + esc(D.jalaliStr(D.todayJalali())) + " — " + num(rows.length) + " سطر</div>";
    }
    var oldSize = state.pageSize, oldPage = state.page;
    state.pageSize = Math.max(rows.length, 1);
    state.page = 0;
    renderReport();
    var restored = false;
    function restore() {
      if (restored) return;
      restored = true;
      state.pageSize = oldSize;
      state.page = oldPage;
      window.removeEventListener("afterprint", restore);
      renderReport();
    }
    window.addEventListener("afterprint", restore);
    window.print();
    setTimeout(restore, 1500);
  }

  /** Rows of the page that is on screen right now. */
  function currentPageRows() {
    var rows = filteredRows();
    var pages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    var page = Math.min(Math.max(state.page, 0), pages - 1);
    var start = page * state.pageSize;
    return { rows: rows.slice(start, start + state.pageSize), total: rows.length };
  }

  /** Copy the table on screen (with the headers) for Excel, Word or a message. */
  async function copyVisibleTable() {
    if (!model) { toast("اول فایل‌ها را بارگذاری کنید."); return; }
    var page = currentPageRows();
    if (!page.rows.length) { toast("سطری برای کپی نیست."); return; }
    var headers = I.reportHeaders;
    function oneLine(v) { return String(v === null || v === undefined ? "" : v).replace(/[\t\r\n]+/g, " ").trim(); }
    var lines = [headers.map(oneLine).join("\t")];
    page.rows.forEach(function (o) { lines.push(o.report.map(oneLine).join("\t")); });
    var text = lines.join("\n");
    var html = '<table dir="rtl" border="1"><thead><tr>' +
      headers.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      page.rows.map(function (o) {
        return "<tr>" + o.report.map(function (v) { return "<td>" + esc(v || "") + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
    var copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({
          "text/plain": new Blob([text], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" })
        })]);
        copied = true;
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (e) { copied = false; }
    if (!copied) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { copied = document.execCommand("copy"); } catch (e2) { copied = false; }
      document.body.removeChild(ta);
    }
    if (copied) toast("جدول کپی شد: " + num(page.rows.length) + " سطر همین صفحه، همراه سرستون‌ها");
    else toast("کپی در این مرورگر ممکن نشد.");
  }

  /** Send the Excel file with the share sheet, or save it for attaching to a message. */
  async function shareWorkbook() {
    if (!model) { toast("اول فایل‌ها را بارگذاری کنید."); return; }
    try {
      var res = await App.exportxlsx.share(model);
      if (res.mode === "shared") toast("فایل اکسل برای ارسال آماده شد.");
      else if (res.mode === "downloaded") toast("این مرورگر ارسال مستقیم ندارد؛ فایل ذخیره شد. آن را در ایمیل یا پیام پیوست کنید: " + res.name);
      else if (res.mode === "cancelled") toast("ارسال لغو شد.");
    } catch (err) {
      toast("ارسال فایل ممکن نشد: " + (err && err.message ? err.message : String(err)));
    }
  }

  /* ---------------- wiring ---------------- */
  function applySettings() {
    document.getElementById("setFaDigits").checked = !!settings.faDigits;
    document.getElementById("setGregorian").checked = !!settings.gregorian;
    applyTheme();
  }

  function bind() {
    document.getElementById("repSearch").oninput = function (e) { state.q = e.target.value; state.page = 0; renderReport(); };
    document.getElementById("btnResetFilters").onclick = function () {
      state.q = "";
      state.year = "";
      state.month = "";
      state.status = [];
      state.applicant = [];
      state.manager = [];
      state.unitHead = [];
      state.dept = defaultDeptValues(model);
      state.page = 0;
      document.getElementById("repSearch").value = "";
      refreshFilters();
      renderReport();
      toast("فیلترها پاک شد.");
    };
    document.getElementById("repYear").onchange = function (e) {
      state.year = e.target.value;
      state.month = "";
      state.page = 0;
      refreshFilters();
      renderReport();
    };
    document.getElementById("repMonth").onchange = function (e) {
      state.month = e.target.value;
      state.page = 0;
      refreshFilters();
      renderReport();
    };
    initPickers();
    document.getElementById("repHideDrafts").onchange = function (e) { state.hideDrafts = e.target.checked; state.page = 0; renderReport(); };
    document.getElementById("repPageSize").onchange = function (e) { state.pageSize = +e.target.value; state.page = 0; renderReport(); };
    document.getElementById("repHideDrafts").checked = state.hideDrafts;
    document.getElementById("repPageSize").value = String(state.pageSize);

    document.getElementById("qSearch").oninput = function () { renderQuality(); };
    document.getElementById("drawerClose").onclick = closeDrawer;
    document.getElementById("drawerBack").onclick = closeDrawer;
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !document.getElementById("drawer").hidden) closeDrawer();
    });

    document.getElementById("btnExport").onclick = function () {
      if (!model) { toast("اول فایل‌ها را بارگذاری کنید."); return; }
      var name = App.exportxlsx.download(model);
      toast("فایل ساخته شد: " + name);
    };
    document.getElementById("btnPrint").onclick = printReport;
    document.getElementById("btnCopy").onclick = copyVisibleTable;
    document.getElementById("btnShare").onclick = shareWorkbook;
    document.getElementById("themeSelect").onchange = function (e) {
      settings.theme = e.target.value;
      App.store.set("settings", settings);
      applyTheme();
    };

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
      settings = { faDigits: false, gregorian: false, theme: "light" };
      toast("داده‌های دستگاه پاک شد.");
      applySettings();
      renderReport();
    };
  }

  return {
    bind: bind,
    setModel: function (m) { model = m; state.dept = defaultDeptValues(m); state.page = 0; refreshFilters(); renderReport(); renderQuality(); renderUpload(null); updateRunInfo(); if (App.dashboard) App.dashboard.render(m); },
    getModel: function () { return model; },
    getSettings: function () { return settings; },
    setSettings: function (s) {
      settings = Object.assign({}, DEFAULT_SETTINGS, s || {});
      applyTheme();
    },
    getLetters: function () { return letters; },
    setLetters: function (l) { letters = l || {}; },
    renderReport: renderReport,
    renderQuality: renderQuality,
    renderUpload: renderUpload,
    setSlot: setSlot,
    onFilterChange: function (field, values) {
      state[field] = values;
      state.page = 0;
      renderReport();
    },
    refreshFilters: refreshFilters,
    updateRunInfo: updateRunInfo,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    toast: toast,
    showOverlay: showOverlay,
    hideOverlay: hideOverlay
  };
})();
