#!/usr/bin/env node
/* Pre-commit guard: the repository must never contain a spreadsheet or a huge file.
 * Usage (hook): node scripts/precommit-check.js    -> exit 1 blocks the commit. */
"use strict";

const { execSync } = require("child_process");

let staged = "";
try {
  staged = execSync("git diff --cached --name-only --diff-filter=ACM", { encoding: "utf8" });
} catch (e) {
  console.error("precommit-check: git is not available, skipped.");
  process.exit(0);
}

const files = staged.split("\n").map((s) => s.trim()).filter(Boolean);
const bad = [];
const big = [];

files.forEach((f) => {
  if (/\.(xlsx|xlsm|xls|csv)$/i.test(f)) bad.push(f);
  if (/^private-data\//.test(f)) bad.push(f);
});

try {
  const sizes = execSync("git ls-files -s --cached", { encoding: "utf8" });
  void sizes;
  files.forEach((f) => {
    try {
      const size = require("fs").statSync(f).size;
      if (size > 5 * 1024 * 1024) big.push(f + " (" + Math.round(size / 1048576) + " MB)");
    } catch (e) { /* deleted file */ }
  });
} catch (e) { /* ignore */ }

if (bad.length || big.length) {
  console.error("\n✖ commit blocked by scripts/precommit-check.js");
  if (bad.length) console.error("  spreadsheets or private-data files staged:\n   " + bad.join("\n   "));
  if (big.length) console.error("  files larger than 5 MB staged:\n   " + big.join("\n   "));
  console.error("\nRemove them with: git restore --staged <file>\n");
  process.exit(1);
}

/* warn on values that look like personnel numbers in staged text files */
try {
  const diff = execSync("git diff --cached -U0 --diff-filter=ACM", { encoding: "utf8" });
  const hits = diff.split("\n").filter((l) => /^\+\+\+/.test(l) === false && /^\+\s*["']?\d{5,6}\s*,/.test(l));
  if (hits.length) {
    console.warn("⚠ " + hits.length + " staged line(s) look like numeric personal data. Check before pushing.");
  }
} catch (e) { /* ignore */ }

console.log("precommit-check: ok (" + files.length + " staged files)");
