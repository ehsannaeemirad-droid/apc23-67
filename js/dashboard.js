/* Dashboard: KPIs, MESC card, backlog, monthly deliveries, consumption by unit. */
var App = App || {};

App.dashboard = (function () {
  "use strict";
  var U = App.util;
  var I = App.i18n;
  var D = App.dates;

  var state = { q: "", year: "", unit: "" };
  var model = null;

  function num(n) {
    var s = U.fmtNum(n);
    return App.ui.getSettings().faDigits ? U.faDigits(s) : s;
  }
  function esc(v) { return U.escapeHtml(v); }
  function badge(t, c) { return '<span class="badge ' + c + '">' + esc(t) + "</span>"; }

  function matchMesc(q) {
    var d = U.digitsOnly(q);
    if (!q || d.length < 4) return [];
    var hits = [];
    for (var code in model.mescMap) {
      if (code.indexOf(d) === 0) hits.push(model.mescMap[code]);
    }
    hits.sort(function (a, b) { return b.ordered - a.ordered; });
    return hits;
  }

  function renderMesCard() {
    var box = document.getElementById("mescCard");
    if (!model) { box.hidden = true; return; }
    var q = U.normalizeFa(state.q);
    var codes = matchMesc(q);
    if (!q || !codes.length) { box.hidden = true; box.innerHTML = ""; return; }

    box.hidden = false;
    var head = codes.length > 1
      ? '<div class="panelhead"><h2>کدهای MESC با این پیشوند</h2><span class="muted">' + num(codes.length) + " کد</span></div>" +
        codes.slice(0, 12).map(function (r) {
          return '<button class="ghost" data-mesc="' + esc(r.code) + '" style="margin:2px">' + esc(r.code) +
            " · سفارش " + num(r.ordered) + "</button>";
        }).join("")
      : "";

    var rec = codes[0];
    var orders = Object.keys(rec.orders);
    var rows = orders.slice(0, 40).map(function (fn) {
      var o = null;
      for (var i = 0; i < model.orders.length; i++) if (model.orders[i].formNumber === fn) { o = model.orders[i]; break; }
      if (!o) return "";
      var line = null;
      for (var j = 0; j < o.lines.length; j++) {
        if (U.digitsOnly(o.lines[j].mesc || "") === U.digitsOnly(rec.code)) { line = o.lines[j]; break; }
      }
      return "<tr>" +
        '<td class="mono">' + esc(o.formNumber) + "</td>" +
        '<td class="mono">' + esc(o.orderNo ? o.source + "-" + o.orderNo : "—") + "</td>" +
        '<td class="num">' + esc(D.jalaliStr(o.createDate)) + "</td>" +
        '<td class="num">' + (line && line.qty !== null ? num(line.qty) : "—") + "</td>" +
        '<td class="num">' + (line ? num(line.delivered) : "—") + "</td>" +
        '<td class="num">' + (line && line.remaining !== null ? num(line.remaining) : "—") + "</td>" +
        '<td class="num">' + (line ? badge(I.state[line.state] || line.state, I.stateClass[line.state] || "b-idle") : "—") + "</td>" +
        "<td>" + esc(U.truncate(line ? line.desc : "", 90)) + "</td>" +
        "</tr>";
    }).join("");

    box.innerHTML =
      '<div class="panelhead"><h2>کارت MESC · <span class="mono">' + esc(rec.code) + "</span></h2>" +
      (rec.isPseudo ? badge("کد موقت سامانه", "b-idle") : badge("کد استاندارد", "b-info")) +
      (rec.multiUnit ? badge("واحدها یکسان نیستند", "b-warn") : "") +
      "</div>" +
      head +
      '<p class="muted small">' + esc(U.truncate(rec.desc, 200)) + "</p>" +
      '<div class="mescgrid">' +
      cell("سفارش داده شده", num(rec.ordered)) +
      cell("دریافت شده", num(rec.delivered)) +
      cell("در جریان", num(rec.inProgress)) +
      cell("باقی‌مانده", num(rec.remaining)) +
      cell("برداشت بدون سفارش", num(rec.unlinkedIssued)) +
      cell("تعداد سفارش", num(rec.orderCount)) +
      cell("آخرین سفارش", rec.lastOrder ? D.jalaliStr(rec.lastOrder) : "—") +
      cell("آخرین تحویل", rec.lastDelivery ? D.jalaliStr(rec.lastDelivery) : "—") +
      cell("میانگین زمان تامین", rec.avgLead === null ? "—" : num(Math.round(rec.avgLead)) + " روز") +
      "</div>" +
      '<div class="tablebox short"><table class="grid small"><thead><tr>' +
      "<th>فرم ۲۳</th><th>شماره سفارش</th><th class=\"num\">تاریخ</th><th class=\"num\">سفارش</th>" +
      "<th class=\"num\">تحویل</th><th class=\"num\">باقی</th><th>وضعیت</th><th>شرح</th></tr></thead><tbody>" +
      (rows || '<tr><td class="empty" colspan="8">سفارشی با این کد پیدا نشد.</td></tr>') +
      "</tbody></table></div>";

    box.querySelectorAll("button[data-mesc]").forEach(function (b) {
      b.onclick = function () { state.q = b.getAttribute("data-mesc"); document.getElementById("dashSearch").value = state.q; render(); };
    });
    function cell(k, v) { return '<div class="cell"><span class="muted small">' + esc(k) + "</span><b>" + v + "</b></div>"; }
  }

  function filteredDeliveries() {
    var q = U.normalizeFa(state.q);
    return model.deliveries.filter(function (d) {
      if (d.statusKind !== "final") return false;
      var when = d.acceptDate || d.applyDate;
      if (state.year && (!when || when.jy !== +state.year)) return false;
      if (state.unit && d.unit !== state.unit) return false;
      if (q && U.normalizeFa([d.formNumber, d.receiver, d.unit, d.note].join(" ")).indexOf(q) === -1 &&
          !d.lines.some(function (l) { return U.normalizeFa([l.desc, l.mesc].join(" ")).indexOf(q) !== -1; })) return false;
      return true;
    });
  }

  function backlogLines() {
    var q = U.normalizeFa(state.q);
    return model.orderLines.filter(function (l) {
      if (!l.order.active || !l.order.orderNo) return false;
      if (l.state !== "OPEN" && l.state !== "PARTIAL" && l.state !== "UNIT") return false;
      if (state.year && l.order.year !== +state.year) return false;
      if (q && U.normalizeFa([l.desc, l.mesc, l.order.formNumber, l.order.orderNo].join(" ")).indexOf(q) === -1) return false;
      return true;
    }).sort(function (a, b) {
      var oa = a.overdueDays === null ? -1 : a.overdueDays;
      var ob = b.overdueDays === null ? -1 : b.overdueDays;
      if (ob !== oa) return ob - oa;
      return (b.ageDays || 0) - (a.ageDays || 0);
    });
  }

  function render() {
    if (!model) return;
    var k = model.kpis;
    document.getElementById("kpis").innerHTML = [
      kpi("سفارش‌های باز", num(k.openOrders), "با شماره پرونده و باقی‌مانده"),
      kpi("سطرهای باز", num(k.openLines), "باز، جزئی، ناسازگار"),
      kpi("سطرهای دارای تأخیر", num(k.overdue), "از تاریخ نیاز گذشته", k.overdue ? "alert" : ""),
      kpi("درصد تحویل", k.fulfillment === null ? "—" : U.pct(k.fulfillment * 100), "مقدار تحویل‌شده ÷ سفارش"),
      kpi("تحویل بدون سفارش", num(k.unlinkedLines), "سطر (برداشت از انبار)"),
      kpi("سفارش در فایل ۲۳ نیست", num(k.orderNotFoundLines), "تحویل با شماره سفارش قدیمی"),
      kpi("در انتظار پرونده", num(k.pendingOrderNo), "فرم ۲۳ بدون شماره پرونده"),
      kpi("کدهای مشکل داده", num(k.issueCount), "در تب سلامت داده")
    ].join("");

    renderMesCard();

    /* backlog */
    var bl = backlogLines().slice(0, 200);
    var bt = document.getElementById("backlogTable");
    bt.tHead.innerHTML = "<tr><th>فرم ۲۳</th><th>شماره سفارش</th><th>شرح</th><th class=\"num\">سفارش</th>" +
      "<th class=\"num\">تحویل</th><th class=\"num\">باقی</th><th class=\"num\">تأخیر (روز)</th><th>وضعیت</th></tr>";
    bt.tBodies[0].innerHTML = bl.map(function (l) {
      return "<tr>" +
        '<td class="mono">' + esc(l.order.formNumber) + "</td>" +
        '<td class="mono">' + esc(l.order.source + "-" + l.order.orderNo) + "</td>" +
        '<td><div class="wrap2" title="' + esc(l.desc) + '">' + esc(l.desc || "—") + "</div></td>" +
        '<td class="num">' + (l.qty === null ? "—" : num(l.qty)) + " " + esc(l.unit) + "</td>" +
        '<td class="num">' + num(l.delivered) + "</td>" +
        '<td class="num">' + (l.remaining === null ? "—" : num(l.remaining)) + "</td>" +
        '<td class="num">' + (l.overdueDays === null ? "—" : num(l.overdueDays)) + "</td>" +
        "<td>" + badge(I.state[l.state] || l.state, I.stateClass[l.state] || "b-idle") + "</td>" +
        "</tr>";
    }).join("") || '<tr><td class="empty" colspan="8">سطر باز با این فیلترها نیست.</td></tr>';

    /* monthly chart */
    var allMonths = Object.keys(model.monthly).map(function (mk) { return model.monthly[mk]; })
      .filter(function (m) { return !state.year || m.year === +state.year; })
      .sort(function (a, b) { return (a.year * 12 + a.month) - (b.year * 12 + b.month); });
    /* the chart shows at most 30 months; the label must say so and must not
       present that partial sum as the total */
    var months = allMonths.slice(-30);
    var hiddenMonths = allMonths.length - months.length;
    var max = Math.max.apply(null, months.map(function (m) { return m.forms; }).concat([1]));
    document.getElementById("monthlyChart").innerHTML = months.length
      ? months.map(function (m, i) {
          var h = Math.max(3, Math.round((m.forms / max) * 150));
          /* a label on every third month keeps 30 columns readable */
          var lab = (i % 3 === 0 || i === months.length - 1) ? String(m.month) : "";
          return '<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center">' +
            '<div class="bar" style="height:' + h + 'px;width:100%" title="' + esc(m.key) + " · " + num(m.forms) + ' فرم"></div>' +
            '<div class="barlab">' + esc(lab) + "</div></div>";
        }).join("")
      : '<p class="muted">تحویل تایید‌شده‌ای با این فیلترها نیست.</p>';
    document.getElementById("monthlyInfo").textContent = months.length
      ? "فرم‌های ۶۷ تایید نهایی · " + num(U.sum(months.map(function (m) { return m.forms; }))) +
        " فرم در ۳۰ ماه اخیر" +
        (hiddenMonths > 0
          ? " · " + num(hiddenMonths) + " ماه قدیمی‌تر رسم نشده (جمع کل " +
            num(U.sum(allMonths.map(function (m) { return m.forms; }))) + " فرم)"
          : "")
      : "";

    /* consumption per unit */
    var finals = filteredDeliveries();
    var byUnit = {};
    finals.forEach(function (d) {
      var un = d.unit || "نامشخص";
      if (!byUnit[un]) byUnit[un] = { unit: un, forms: 0, lines: 0, withOrder: 0 };
      byUnit[un].forms++;
      byUnit[un].lines += d.lines.length;
      if (d.lines.some(function (l) { return !!l.orderLine; })) byUnit[un].withOrder++;
    });
    var urows = Object.keys(byUnit).map(function (k2) { return byUnit[k2]; })
      .sort(function (a, b) { return b.forms - a.forms; }).slice(0, 40);
    var ut = document.getElementById("unitTable");
    ut.tHead.innerHTML = "<tr><th>واحد تحویل گیرنده</th><th class=\"num\">فرم ۶۷</th><th class=\"num\">سطر</th><th class=\"num\">با اتصال به سفارش</th></tr>";
    ut.tBodies[0].innerHTML = urows.map(function (r) {
      return "<tr><td>" + esc(r.unit) + '</td><td class="num">' + num(r.forms) + '</td>' +
        '<td class="num">' + num(r.lines) + '</td><td class="num">' + num(r.withOrder) + "</td></tr>";
    }).join("") || '<tr><td class="empty" colspan="4">داده‌ای نیست.</td></tr>';

    /* top remaining by MESC */
    var tops = Object.keys(model.mescMap).map(function (c) { return model.mescMap[c]; })
      .filter(function (r) { return r.remaining > 0 && !r.isPseudo; })
      .sort(function (a, b) { return b.remaining - a.remaining; }).slice(0, 40);
    var tt = document.getElementById("topRemaining");
    tt.tHead.innerHTML = "<tr><th>MESC</th><th>شرح</th><th class=\"num\">سفارش</th><th class=\"num\">تحویل</th><th class=\"num\">باقی</th><th class=\"num\">سفارش‌ها</th></tr>";
    tt.tBodies[0].innerHTML = tops.map(function (r) {
      return "<tr>" +
        '<td class="mono">' + esc(r.code) + "</td>" +
        '<td><div class="wrap2" title="' + esc(r.desc) + '">' + esc(U.truncate(r.desc, 70)) + "</div></td>" +
        '<td class="num">' + num(r.ordered) + "</td>" +
        '<td class="num">' + num(r.delivered) + "</td>" +
        '<td class="num"><strong>' + num(r.remaining) + "</strong></td>" +
        '<td class="num">' + num(r.orderCount) + "</td></tr>";
    }).join("") || '<tr><td class="empty" colspan="6">باقی‌مانده‌ای با کد MESC استاندارد ثبت نشده است.</td></tr>';

    function kpi(k2, v, s2, cls) {
      return '<div class="kpi ' + (cls || "") + '"><div class="k">' + esc(k2) + '</div><div class="v">' + v +
        '</div><div class="s">' + esc(s2) + "</div></div>";
    }
  }

  function bind() {
    document.getElementById("dashSearch").oninput = function (e) { state.q = e.target.value; render(); };
    document.getElementById("dashYear").onchange = function (e) { state.year = e.target.value; render(); };
    document.getElementById("dashUnit").onchange = function (e) { state.unit = e.target.value; render(); };
    document.getElementById("dashReset").onclick = function () {
      /* change the object in place: App.dashboard.state must stay the same object,
         because the report view reads it to preselect the filters */
      state.q = "";
      state.year = "";
      state.unit = "";
      document.getElementById("dashSearch").value = "";
      document.getElementById("dashYear").value = "";
      document.getElementById("dashUnit").value = "";
      render();
    };
  }

  return {
    state: state,
    bind: bind,
    render: function (m) { model = m; if (m) render(); },
    getState: function () { return state; }
  };
})();
