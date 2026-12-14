/* Local storage of THIS device only: manual letter numbers, settings, last-run summary.
 * IndexedDB, no server, no sync. Backup and restore are plain JSON files. */
var App = App || {};

App.store = (function () {
  "use strict";
  var DB_NAME = "orders-app";
  var STORE = "kv";
  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) { reject(new Error("IndexedDB در این مرورگر نیست")); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function tx(mode) {
    return open().then(function (db) {
      return db.transaction(STORE, mode).objectStore(STORE);
    });
  }

  function get(key, fallback) {
    return tx("readonly").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.get(key);
        r.onsuccess = function () { resolve(r.result === undefined ? fallback : r.result); };
        r.onerror = function () { resolve(fallback); };
      });
    }).catch(function () { return fallback; });
  }

  function set(key, value) {
    return tx("readwrite").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.put(value, key);
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  function all() {
    return tx("readonly").then(function (s) {
      return new Promise(function (resolve) {
        var out = {};
        var r = s.openCursor();
        r.onsuccess = function () {
          var c = r.result;
          if (c) { out[c.key] = c.value; c.continue(); } else resolve(out);
        };
        r.onerror = function () { resolve({}); };
      });
    }).catch(function () { return {}; });
  }

  function wipe() {
    return tx("readwrite").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.clear();
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  function replaceAll(obj) {
    return wipe().then(function () {
      var keys = Object.keys(obj || {});
      return keys.reduce(function (chain, k) {
        return chain.then(function () { return set(k, obj[k]); });
      }, Promise.resolve(true));
    });
  }

  return { get: get, set: set, all: all, wipe: wipe, replaceAll: replaceAll };
})();
