/* Bootstrap: tabs, the two upload buttons, processing and the link between the pieces. */
var App = App || {};

App.main = (function () {
  "use strict";

  /* one slot per form: a new file in a slot replaces only that form */
  var slots = { f23: null, f67: null };

  function go(view) {
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-view") === view);
    });
    document.querySelectorAll(".view").forEach(function (v) {
      v.classList.toggle("active", v.id === "view-" + view);
    });
  }

  async function loadLocal() {
    var letters = await App.store.get("letters", {});
    var settings = await App.store.get("settings", { faDigits: false, gregorian: false });
    App.ui.setLetters(letters);
    App.ui.setSettings(settings);
    App.ui.refreshFilters();
    App.ui.renderReport();
  }

  function showProblems(messages) {
    var list = document.getElementById("checklist");
    list.innerHTML = messages.map(function (m) {
      return '<div class="chkitem bad"><span class="dot"></span><span>' + App.util.escapeHtml(m) + "</span></div>";
    }).join("");
  }

  function slotLabel(kind) { return kind === "f23" ? "فرم ۲۳" : "فرم ۶۷"; }

  /** Both files are present: build the report again from them. */
  function buildFromSlots() {
    var tables = slots.f23.tables.concat(slots.f67.tables);
    var parsed = App.read.assemble(tables, [slots.f23.info, slots.f67.info]);
    parsed.errors = (slots.f23.errors || []).concat(slots.f67.errors || [], parsed.errors || []);
    parsed.warnings = (slots.f23.warnings || []).concat(slots.f67.warnings || [], parsed.warnings || []);
    if (parsed.errors && parsed.errors.length) {
      showProblems(parsed.errors);
      App.ui.toast("خواندن فایل‌ها کامل نشد: " + parsed.errors[0]);
      return;
    }
    App.ui.showOverlay("در حال ساخت گزارش…");
    var model = App.model.build(parsed, { letters: App.ui.getLetters() });
    App.ui.setModel(model);
    App.ui.renderUpload(parsed);
    App.store.set("lastRun", {
      at: new Date().toISOString(),
      files: parsed.fileInfo.map(function (f) { return f.name; }),
      orders: model.stats.orders,
      deliveries: model.stats.deliveries
    });
    document.getElementById("checklist").innerHTML = "";
    go("report");
    App.ui.toast("گزارش ساخته شد: " + model.stats.orders + " سفارش، " + model.stats.deliveries + " فرم ۶۷");
    if (model.warnings && model.warnings.length) App.ui.toast(model.warnings[0]);
  }

  async function handleOne(kind, file) {
    if (!file) return;
    var label = slotLabel(kind);
    App.ui.showOverlay("در حال خواندن فایل " + label + "…");
    await new Promise(function (r) { setTimeout(r, 30); });
    var res;
    try {
      res = await App.read.parseOne(file);
    } catch (err) {
      App.ui.hideOverlay();
      var msg = "خطای غیرمنتظره در پردازش: " + (err && err.message ? err.message : String(err));
      App.ui.setSlot(kind, { name: file.name, state: "bad", text: msg });
      App.ui.toast(msg);
      if (window.console) console.error(err);
      return;
    }
    if (res.errors && res.errors.length) {
      App.ui.hideOverlay();
      App.ui.setSlot(kind, { name: file.name, state: "bad", text: res.errors[0] });
      App.ui.toast(res.errors[0]);
      return;
    }
    if (res.kind !== kind) {
      App.ui.hideOverlay();
      var wrong = res.kind === "f23"
        ? "این فایل داده‌های فرم ۲۳ را دارد. آن را با دکمه «انتخاب فایل فرم ۲۳» بارگذاری کنید."
        : (res.kind === "f67"
          ? "این فایل داده‌های فرم ۶۷ را دارد. آن را با دکمه «انتخاب فایل فرم ۶۷» بارگذاری کنید."
          : (res.kind === "mixed"
            ? "این فایل شیت‌های هر دو فرم را دارد. فایل فرم ۲۳ و فایل فرم ۶۷ را جداگانه بارگذاری کنید."
            : "در این فایل شیت‌های فرم ۲۳ یا فرم ۶۷ پیدا نشد."));
      App.ui.setSlot(kind, { name: file.name, state: "bad", text: wrong });
      App.ui.toast(wrong);
      return;
    }
    slots[kind] = res;
    App.ui.setSlot(kind, {
      name: file.name,
      state: "ok",
      text: "فایل " + label + " خوانده شد — " + res.tables.length + " شیت، " +
        res.tables.reduce(function (t, tb) { return t + tb.rows.length; }, 0) + " سطر داده"
    });
    App.ui.hideOverlay();
    if (slots.f23 && slots.f67) {
      buildFromSlots();
      App.ui.hideOverlay();
    } else {
      var other = kind === "f23" ? "فرم ۶۷" : "فرم ۲۳";
      App.ui.toast("فایل " + label + " خوانده شد. حالا فایل " + other + " را بارگذاری کنید.");
    }
  }

  function bindUpload() {
    [["f23", "btnPick23", "fileInput23", "upcard23"],
     ["f67", "btnPick67", "fileInput67", "upcard67"]].forEach(function (ids) {
      var kind = ids[0];
      var btn = document.getElementById(ids[1]);
      var input = document.getElementById(ids[2]);
      var card = document.getElementById(ids[3]);
      if (!btn || !input || !card) return;
      btn.addEventListener("click", function () { input.click(); });
      input.addEventListener("change", function () {
        var chosen = (input.files || [])[0];
        input.value = "";
        handleOne(kind, chosen);
      });
      card.addEventListener("dragenter", function (e) { e.preventDefault(); card.classList.add("over"); });
      card.addEventListener("dragover", function (e) { e.preventDefault(); card.classList.add("over"); });
      card.addEventListener("dragleave", function () { card.classList.remove("over"); });
      card.addEventListener("drop", function (e) {
        e.preventDefault();
        card.classList.remove("over");
        var f = e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files[0] : null;
        handleOne(kind, f);
      });
    });
  }

  async function init() {
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.onclick = function () { go(b.getAttribute("data-view")); };
    });
    App.ui.bind();
    App.dashboard.bind();
    bindUpload();
    App.ui.setSlot("f23", null);
    App.ui.setSlot("f67", null);
    await loadLocal();
    var last = await App.store.get("lastRun", null);
    if (last && last.at) {
      var day = last.at.slice(0, 10);
      var j = App.jalali.toJalali(+day.slice(0, 4), +day.slice(5, 7), +day.slice(8, 10));
      document.getElementById("runInfo").textContent =
        "آخرین بارگذاری ذخیره‌شده: " + j.jy + "/" + j.jm + "/" + j.jd +
        " — برای دیدن گزارش، دو فایل را دوباره بارگذاری کنید";
    }
  }

  return {
    init: init,
    go: go,
    handleOne: handleOne,
    loadLocal: loadLocal
  };
})();

document.addEventListener("DOMContentLoaded", function () { App.main.init(); });
