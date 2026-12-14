#!/usr/bin/env python3
"""Phase 0 inspector: reads the two real exports and prints AGGREGATE findings only.

No personal values are printed (names, personnel numbers, phone numbers are counted, not shown).
Run:  python scripts/inspect_data.py 23.xlsx 67.xlsx
"""
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from datetime import datetime

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PRNS = "{http://schemas.openxmlformats.org/package/2006/relationships}"


def col_index(ref):
    letters = re.match(r"([A-Z]+)", ref).group(1)
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def load_shared_strings(z):
    if "xl/sharedStrings.xml" not in z.namelist():
        return []
    root = ET.fromstring(z.read("xl/sharedStrings.xml"))
    out = []
    for si in root.findall(NS + "si"):
        out.append("".join(t.text or "" for t in si.iter(NS + "t")))
    return out


def sheet_map(z):
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    rid_to_target = {}
    for rel in rels:
        rid_to_target[rel.get("Id")] = rel.get("Target")
    out = []
    for sh in wb.find(NS + "sheets"):
        rid = sh.get(RNS + "id")
        target = rid_to_target[rid]
        if not target.startswith("/"):
            target = "xl/" + target.lstrip("./")
        else:
            target = target.lstrip("/")
        out.append((sh.get("name"), target))
    return out


def read_sheet(z, path, shared):
    """Return rows: list of dict {colIndex: (value, kind)} where kind in s|n|b|str|e."""
    rows = []
    with z.open(path) as f:
        cur = None
        for event, el in ET.iterparse(f, events=("start", "end")):
            if el.tag == NS + "row" and event == "end":
                rows.append(cur or {})
                cur = None
                el.clear()
            elif el.tag == NS + "c" and event == "end":
                ref = el.get("r") or ""
                if not ref:
                    continue
                t = el.get("t") or "n"
                v = el.find(NS + "v")
                isel = el.find(NS + "is")
                if t == "s" and v is not None:
                    val = shared[int(v.text)]
                    kind = "s"
                elif t == "inlineStr":
                    val = "".join(x.text or "" for x in (isel.iter(NS + "t") if isel is not None else []))
                    kind = "inline"
                elif v is not None:
                    val = v.text
                    kind = {"n": "n", "b": "b", "str": "str", "e": "e"}.get(t, "n")
                else:
                    val = None
                    kind = "empty"
                if val is not None and val != "":
                    if cur is None:
                        cur = {}
                    cur[col_index(ref)] = (val, kind)
    return rows


def has_labels(grid):
    """Row 2 holds Persian labels when the sheet is in the documented layout."""
    if len(grid) < 2 or not grid[0]:
        return False
    first_key = grid[0][0][0]
    a2 = grid[1][0][0] if grid[1] else None
    if a2 is None:
        return False
    if first_key == "FormNumber":
        return a2 is not None and not re.match(r"^\d{4}/\d+$", str(a2))
    return True


def table_from_rows(rows):
    if not rows:
        return [], [], []
    ncols = max((max(r) + 1) for r in rows if r) if any(rows) else 0
    grid = []
    for r in rows:
        grid.append([r.get(i, (None, "empty")) for i in range(ncols)])
    keys = [g[0] for g in grid[0]]
    return keys, grid


def main():
    f23, f67 = sys.argv[1], sys.argv[2]
    report = {}
    for label, path in (("23", f23), ("67", f67)):
        with zipfile.ZipFile(path) as z:
            shared = load_shared_strings(z)
            info = {"sheets": []}
            for name, target in sheet_map(z):
                rows = read_sheet(z, target, shared)
                keys, grid = table_from_rows(rows)
                sig = set(k for k in keys if k)
                info["sheets"].append({
                    "name": name,
                    "parts": target,
                    "dataRows": len(grid),
                    "cols": len(keys),
                    "keys": [k if k else None for k in keys],
                    "labelRow": [c[0] for c in grid[1]] if len(grid) > 1 and has_labels(grid) else "NO_LABEL_ROW",
                    "dataStartRow": 3 if (len(grid) > 1 and has_labels(grid)) else 2,
                    "signatureHit": sorted(sig & {"bargdarkhastavaliyeh", "koamaliati", "shoreserial1",
                                                  "modatzamankharid", "SHOMARESERIYAl", "ITEMDESCRIPTION"}),
                })
                info.setdefault("grids", {})[name] = grid
        report[label] = info

    # keep grids for analysis but drop keys noise on print of grids
    g23 = report["23"].pop("grids")
    g67 = report["67"].pop("grids")

    print("### FILES")
    print(json.dumps({k: report[k]["sheets"] for k in report}, ensure_ascii=False, indent=1)[:200])

    def pick(grids, sig):
        for name, grid in grids.items():
            keys = set(c[0] for c in grid[0] if c[0])
            if sig in keys:
                return name, grid
        return None, None

    def rows_as_dicts(grid):
        keys = [c[0] for c in grid[0]]
        start = 3 if has_labels(grid) else 2
        out = []
        for g in grid[start:]:
            d = {}
            for i, k in enumerate(keys):
                if not k:
                    continue
                v, kind = g[i]
                d[k] = (v, kind)
            out.append(d)
        return out

    n23h, grid23h = pick(g23, "bargdarkhastavaliyeh")
    n23i, grid23i = pick(g23, "koamaliati")
    n23s, grid23s = pick(g23, "shoreserial1")
    n23p, grid23p = pick(g23, "modatzamankharid")
    n67h, grid67h = pick(g67, "SHOMARESERIYAl")
    n67i, grid67i = pick(g67, "ITEMDESCRIPTION")

    print("\n### SHEET DETECTION")
    for label, grid, name in (("23-header", grid23h, n23h), ("23-items", grid23i, n23i),
                              ("23-serial", grid23s, n23s), ("23-purchase", grid23p, n23p),
                              ("67-header", grid67h, n67h), ("67-items", grid67i, n67i)):
        print(label, "->", name, "rows:", len(grid) if grid else 0, "cols:", len(grid[0]) if grid else 0)

    print("\n### SIGNATURES")
    for label, grid in (("23", grid23h), ("67", grid67h)):
        print(label, "row1 keys:", [c[0] for c in grid[0]][:80])
        has_lbl = has_labels(grid)
        print(label, "label row present:", has_lbl)
        if has_lbl:
            print(label, "row2 labels:", [str(c[0])[:28] for c in grid[1]][:80])

    def statuses(rows, key="FormStatus"):
        c = Counter()
        for d in rows:
            v = d.get(key, (None,))[0]
            c[v if v else "(empty)"] += 1
        return c

    r23h = rows_as_dicts(grid23h)
    r67h = rows_as_dicts(grid67h)
    r23i = rows_as_dicts(grid23i)
    r67i = rows_as_dicts(grid67i)
    r23s = rows_as_dicts(grid23s)
    r23p = rows_as_dicts(grid23p)

    print("\n### STATUS VALUES")
    print("23:", dict(statuses(r23h)))
    print("67:", dict(statuses(r67h)))

    print("\n### REASONS (23) top20")
    print(dict(Counter(d.get("FormStatusReason", (None,))[0] or "(empty)" for d in r23h).most_common(20)))

    def kinds(rows, key):
        c = Counter()
        for d in rows:
            v, kind = d.get(key, (None, "empty"))
            if v in (None, ""):
                c["empty"] += 1
            elif kind == "n":
                c["number"] += 1
            else:
                c["text"] += 1
        return dict(c)

    print("\n### NUMERIC vs TEXT for ID columns")
    for key in ("FormNumber", "shomarehparvandeh", "shomareanbar", "markaz1", "markaz2"):
        print("23", key, kinds(r23h, key))
    for key in ("FormNumber", "shomarehdarkhast", "shomaremovaghat", "shomarehsefaresh",
                "noekharid", "shomareh44m", "tedad", "shomarepersoneli"):
        print("67", key, kinds(r67h, key))

    print("\n### SHOMAREHDARKHAST (67) text shapes")
    shapes = Counter()
    samples = []
    for d in r67h:
        v, kind = d.get("shomarehdarkhast", (None, "empty"))
        if not v:
            shapes["empty"] += 1
            continue
        s = str(v)
        if re.search(r"[eE]\+", s):
            shapes["scientific"] += 1
            samples.append(s)
        elif re.fullmatch(r"\d{12}", s):
            shapes["12digits"] += 1
        elif re.fullmatch(r"\d{14}", s):
            shapes["14digits"] += 1
        elif re.fullmatch(r"\d+", s):
            shapes["otherlen%d" % len(s)] += 1
        else:
            shapes["text"] += 1
        if kind == "n":
            shapes["numeric_cell"] += 1
    print(dict(shapes))

    print("\n### ORDER NUMBERS")
    on23 = Counter()
    for d in r23h:
        v = d.get("shomarehparvandeh", (None,))[0]
        if v in (None, ""):
            on23["empty"] += 1
        else:
            s = str(v)
            on23["len%d" % len(s) if s.isdigit() else "nondigit"] += 1
    print("23 shomarehparvandeh:", dict(on23))
    on67 = Counter()
    for d in r67h:
        v = d.get("shomarehsefaresh", (None,))[0]
        if v in (None, ""):
            on67["empty"] += 1
        else:
            s = str(v)
            on67["len%d" % len(s) if s.isdigit() else "nondigit"] += 1
            on67["starts23" if s.startswith("23") else "not23"] += 1
    print("67 shomarehsefaresh:", dict(on67))
    print("23 manbakharid:", dict(Counter(d.get("manbakharid", (None,))[0] or "(empty)" for d in r23h)))
    print("67 noekharid:", dict(Counter(d.get("noekharid", (None,))[0] or "(empty)" for d in r67h)))

    # eslah
    print("\n### CORRECTIONS")
    esh = Counter()
    for d in r23h:
        a = d.get("bargdarkhastavaliyeh_22", (None,))[0]
        e = d.get("eslah", (None,))[0]
        if str(a).upper() == "TRUE":
            esh["correctionSheet"] += 1
            if e:
                esh["withEslah"] += 1
                esh["eslahShape_" + ("slash" if "/" in str(e) else "other")] += 1
            else:
                esh["noEslah"] += 1
    print(dict(esh))

    print("\n### 626263 search")
    hits = Counter()
    for label, grid in (("23h", grid23h), ("23i", grid23i), ("23s", grid23s), ("23p", grid23p),
                        ("67h", grid67h), ("67i", grid67i)):
        keys = [c[0] for c in grid[0]]
        for row in grid[(3 if has_labels(grid) else 2):]:
            for i, (v, kind) in enumerate(row):
                if v and "626263" in str(v):
                    hits[(label, keys[i])] += 1
    print(dict(hits))

    print("\n### LONG NUMERIC-ISH TEXT CELLS (5-7 digits) per column, 23 header")
    cand = defaultdict(Counter)
    for d in r23h:
        for k, (v, kind) in d.items():
            if v and re.fullmatch(r"\d{5,7}", str(v)):
                cand[k][kind] += 1
    print({k: dict(v) for k, v in cand.items() if any(v.get("s", 0) or v.get("n", 0) for _ in [0])})

    print("\n### 23 ITEMS")
    print("rows:", len(r23i))
    filled = sum(1 for d in r23i if d.get("sharhkala", (None,))[0] or d.get("meghdar", (None,))[0])
    print("non-empty item rows:", filled, "forms with items:", len({d.get("FormNumber", (None,))[0] for d in r23i if d.get("sharhkala", (None,))[0]}))
    print("shomaretabaghehbandi non-empty:", sum(1 for d in r23i if d.get("shomaretabaghehbandi", (None,))[0]))
    print("meghdar kinds:", kinds(r23i, "meghdar"))
    print("vahedkala:", dict(Counter(d.get("vahedkala", (None,))[0] or "(empty)" for d in r23i).most_common(40)))
    print("currencyField1 distinct:", len(set(str(d.get("currencyField1", (None,))[0]) for d in r23i)))

    print("\n### 67 ITEMS: fill patterns")
    pat = Counter()
    mesc = Counter()
    mescD = 0
    mescJ = 0
    for d in r67i:
        b = d.get("quantity", (None,))[0]
        c1 = d.get("UNIT1", (None,))[0]
        h = d.get("quantity_1", (None,))[0]
        i2 = d.get("UNIT2", (None,))[0]
        pat["BC" if (b or c1) and not (h or i2) else "HI" if (h or i2) and not (b or c1) else
            "both" if (b or c1) and (h or i2) else "none"] += 1
        mv = d.get("MESC", (None,))[0]
        mj = d.get("MESC_42", (None,))[0]
        if mv:
            mescD += 1
        if mj:
            mescJ += 1
        code = mv or mj
        if code:
            s = str(code)
            mesc["len%d" % len(s)] += 1
            g = str(d.get("shomaredarkhast", (None,))[0] or "")
            it = str(d.get("ITNO", (None,))[0] or d.get("ITNO_30", (None,))[0] or "")
            digits = re.sub(r"\D", "", g)
            if len(s) == 14 and len(digits) >= 5 and it:
                try:
                    if s[7:12] == digits[-5:] and s[12:] == str(int(float(it))).zfill(2):
                        mesc["pseudo"] += 1
                    else:
                        mesc["notPseudo"] += 1
                except Exception:
                    mesc["notPseudo"] += 1
            else:
                mesc["notPseudo"] += 1
    print("pattern:", dict(pat))
    print("MESC col D filled:", mescD, "col J filled:", mescJ, "total rows:", len(r67i))
    print("mesc lengths/pseudo:", dict(mesc))
    print("mesc D!=J when both:", sum(1 for d in r67i if d.get("MESC", (None,))[0] and d.get("MESC_42", (None,))[0] and d.get("MESC", (None,))[0] != d.get("MESC_42", (None,))[0]))

    print("\n### LINKAGE")
    forms23 = {d.get("FormNumber", (None,))[0] for d in r23h if d.get("FormNumber", (None,))[0]}
    order_nos = set()
    for d in r23h:
        v = d.get("shomarehparvandeh", (None,))[0]
        if v:
            order_nos.add(str(v).strip())
    forms67 = {d.get("FormNumber", (None,))[0] for d in r67h if d.get("FormNumber", (None,))[0]}
    print("23 form count:", len(forms23), "67 form count:", len(forms67))
    print("23 items orphans:", len({d.get("FormNumber", (None,))[0] for d in r23i} - forms23))
    print("23 serial orphans:", len({d.get("FormNumber", (None,))[0] for d in r23s} - forms23))
    print("23 purchase orphans:", len({d.get("FormNumber", (None,))[0] for d in r23p} - forms23))
    print("67 items orphans:", len({d.get("FormNumber", (None,))[0] for d in r67i} - forms67))
    # 67 lines: order known?
    def norm_order(x):
        d = re.sub(r"\D", "", str(x or ""))
        return d if len(d) == 8 and d.startswith("23") else None
    line_order = Counter()
    for d in r67i:
        g = d.get("shomaredarkhast", (None,))[0]
        h = d.get("shomarehsefaresh", (None,))[0]
        o1 = norm_order(g)
        o2 = norm_order(h)
        if not (g or h):
            line_order["noRef"] += 1
        elif o1 and o2 and o1 == o2:
            line_order["both_agree"] += 1
        elif o1 and o2 and o1 != o2:
            line_order["both_conflict"] += 1
        elif o1:
            line_order["lineOnly"] += 1
        elif o2:
            line_order["headerOnly"] += 1
        else:
            line_order["unparsable"] += 1
        if o1 and o1 in order_nos:
            line_order["line_match23"] += 1
        if o2 and o2 in order_nos:
            line_order["header_match23"] += 1
    print("67 line refs:", dict(line_order))
    # 67 per order header
    per = Counter()
    for d in r67h:
        o = norm_order(d.get("shomarehsefaresh", (None,))[0])
        per[o] += 1
    dist = Counter(per.values())
    print("67 forms per order header:", dict(dist), "orders with 67:", len([k for k in per if k]))

    print("\n### DATES")
    for key in ("CreateDate", "CreateDatePersian", "AcceptanceDate", "PersianAcceptanceDate",
                "tarikh2niyaz", "tarikhniyaz", "tarikh"):
        c = Counter()
        for d in r23h:
            v, kind = d.get(key, (None, "empty"))
            if v:
                s = str(v)
                c["long" if kind == "n" else ("slash" if "/" in s else "text")] += 1
        print("23", key, dict(c))
    for key in ("CreateDate", "CreateDatePersian", "AcceptanceDate", "PersianAcceptanceDate", "tarikh"):
        c = Counter()
        for d in r67h:
            v, kind = d.get(key, (None, "empty"))
            if v:
                s = str(v)
                c["placeholder1398" if "1398" in s else ("slash" if "/" in s else "text")] += 1
        print("67", key, dict(c))
    ph = Counter()
    for d in r67h:
        v = d.get("tarikh", (None,))[0]
        if v and str(v).startswith("1398"):
            ph[str(v)[:10]] += 1
    print("67 tarikh placeholder values:", dict(ph))

    print("\n### SAMPLE 23 serial sheet values")
    print("shoreserial1 filled:", sum(1 for d in r23s if d.get("shoreserial1", (None,))[0]))
    print("tedadaghlam filled:", sum(1 for d in r23s if d.get("tedadaghlam", (None,))[0]))
    print("vahedkala_93 values:", dict(Counter(d.get("vahedkala_93", (None,))[0] or "(empty)" for d in r23s).most_common(10)))
    # verify shomaremarkaz == markaz1
    m1 = {d.get("FormNumber", (None,))[0]: d.get("markaz1", (None,))[0] for d in r23h}
    agree = Counter()
    for d in r23s:
        f = d.get("FormNumber", (None,))[0]
        sm = str(d.get("shomaremarkaz", (None,))[0] or "")
        v = str(m1.get(f) or "")
        if not sm:
            continue
        agree["agree" if sm == v else "differ"] += 1
    print("shomaremarkaz vs markaz1:", dict(agree))

    print("\n### PURCHASE SHEET (23 S4)")
    print("ravalkharid:", dict(Counter(d.get("ravalkharid", (None,))[0] or "(empty)" for d in r23p)))
    print("satehkharid11:", dict(Counter(d.get("satehkharid11", (None,))[0] or "(empty)" for d in r23p).most_common(10)))
    print("shomareresid_90 non-empty:", sum(1 for d in r23p if d.get("shomareresid_90", (None,))[0]))
    print("nameforoshandeh non-empty:", sum(1 for d in r23p if d.get("nameforoshandeh", (None,))[0]))

    print("\n### satehkharid (23 header)", dict(Counter(d.get("satehkharid", (None,))[0] or "(empty)" for d in r23h).most_common(10)))
    print("### jahatestefadeh_27", dict(Counter(d.get("jahatestefadeh_27", (None,))[0] or "(empty)" for d in r23h).most_common(20)))
    print("### namevahed (67)", dict(Counter(d.get("namevahed", (None,))[0] or "(empty)" for d in r67h).most_common(25)))
    print("### tedad (67)", dict(Counter(str(d.get("tedad", (None,))[0]) for d in r67h).most_common(10)))


if __name__ == "__main__":
    main()
