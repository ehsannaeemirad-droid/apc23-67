/* Bootstrap: tabs, file drop, processing and the link between the pieces. */
var App = App || {};

App.main = (function () {
  "use strict";

  var lastParsed = null;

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

  async function handleFiles(files) {
    if (!files || !files.length) return;
    App.ui.showOverlay("در حال خواندن " + (files.length > 1 ? "فایل‌ها" : "فایل") + "…");
    await new Promise(function (r) { setTimeout(r, 30); });
    try {
      var parsed = await App.read.parseFiles(files);
      if (parsed.errors && parsed.errors.length) {
        App.ui.hideOverlay();
        showProblems(parsed.errors);
        App.ui.toast("خواندن فایل کامل نشد: " + parsed.errors[0]);
        return;
      }
      App.ui.showOverlay("در حال ساخت گزارش…");
      await new Promise(function (r) { setTimeout(r, 30); });

      var model = App.model.build(parsed, { letters: App.ui.getLetters() });
      lastParsed = parsed;
      App.ui.setModel(model);
      App.ui.renderUpload(parsed);
      App.store.set("lastRun", {
        at: new Date().toISOString(),
        files: parsed.fileInfo.map(function (f) { return f.name; }),
        orders: model.stats.orders,
        deliveries: model.stats.deliveries
      });
      go("report");
      App.ui.toast("گزارش ساخته شد: " + model.stats.orders + " سفارش، " + model.stats.deliveries + " فرم ۶۷");
      if (model.warnings && model.warnings.length) {
        App.ui.toast(model.warnings[0]);
      }
    } catch (err) {
      App.ui.hideOverlay();
      showProblems(["خطای غیرمنتظره در پردازش: " + (err && err.message ? err.message : String(err))]);
      if (window.console) console.error(err);
      return;
    }
    App.ui.hideOverlay();
  }

  function bindDrop() {
    var drop = document.getElementById("drop");
    var input = document.getElementById("fileInput");

    drop.addEventListener("click", function () { input.click(); });
    drop.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
    });
    ["dragenter", "dragover"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "dragend"].forEach(function (ev) {
      drop.addEventListener(ev, function () { drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (e) {
      e.preventDefault();
      drop.classList.remove("over");
      handleFiles(e.dataTransfer.files);
    });
    /* Copy the chosen files first: clearing input.value empties input.files,
       and handleFiles reads them after an await, so it saw an empty list. */
    input.addEventListener("change", function () {
      var chosen = Array.prototype.slice.call(input.files || []);
      input.value = "";
      handleFiles(chosen);
    });

    /* dropping anywhere on the upload view also works */
    var view = document.getElementById("view-upload");
    view.addEventListener("dragover", function (e) { e.preventDefault(); });
    view.addEventListener("drop", function (e) {
      e.preventDefault();
      if (e.target === drop || drop.contains(e.target)) return;
      handleFiles(e.dataTransfer.files);
    });
  }

  async function init() {
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.onclick = function () { go(b.getAttribute("data-view")); };
    });
    App.ui.bind();
    App.dashboard.bind();
    bindDrop();
    await loadLocal();
    var last = await App.store.get("lastRun", null);
    if (last && last.at) {
      var day = last.at.slice(0, 10);
      var j = App.jalali.toJalali(+day.slice(0, 4), +day.slice(5, 7), +day.slice(8, 10));
      document.getElementById("runInfo").textContent =
        "آخرین بارگذاری ذخیره‌شده: " + j.jy + "/" + j.jm + "/" + j.jd +
        " — برای دیدن گزارش، فایل‌ها را دوباره بارگذاری کنید";
    }
  }

  return {
    init: init,
    go: go,
    handleFiles: handleFiles,
    loadLocal: loadLocal
  };
})();

document.addEventListener("DOMContentLoaded", function () { App.main.init(); });
