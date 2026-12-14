#!/usr/bin/env python3
"""Second pass: test linking rules and date cell shapes on the real exports.
Prints aggregates only. Run: python scripts/analyze_links.py 23.xlsx 67.xlsx
"""
import re
import sys
from collections import Counter, defaultdict

sys.path.insert(0, "scripts")
from inspect_data import load_shared_strings, sheet_map, read_sheet, table_from_rows, has_labels


def rows_as_dicts(grid):
    keys = [str(c[0]) if c[0] else "" for c in grid[0]]
    start = 3 if has_labels(grid) else 2
    out = []
    for g in grid[start:]:
        d = {}
        for i, k in enumerate(keys):
            if k:
                d[k] = g[i]
        out.append(d)
    return out


def main():
    f23, f67 = sys.argv[1], sys.argv[2]
    grids = {}
    for label, path in (("23", f23), ("67", f67)):
        import zipfile
        with zipfile.ZipFile(path) as z:
            shared = load_shared_strings(z)
            for name, target in sheet_map(z):
                keys, grid = table_from_rows(read_sheet(z, target, shared))
                grids[(label, name)] = grid

    def pick(label, sig):
        for (lbl, name), grid in grids.items():
            if lbl == label and sig in set(str(c[0]) for c in grid[0] if c[0]):
                return grid
        raise SystemExit("missing " + sig)

    g23h, g23i = pick("23", "bargdarkhastavaliyeh"), pick("23", "koamaliati")
    g67h, g67i = pick("67", "SHOMARESERIYAl"), pick("67", "ITEMDESCRIPTION")
    r23h, r23i = rows_as_dicts(g23h), rows_as_dicts(g23i)
    r67h, r67i = rows_as_dicts(g67h), rows_as_dicts(g67i)

    def txt(d, k):
        v = d.get(k, (None,))[0]
        return str(v).strip() if v not in (None, "") else ""

    # ---------- date cell shapes ----------
    print("### RAW SHAPES (no values printed)")
    for key in ("CreateDate", "CreateDatePersian", "PersianAcceptanceDate", "tarikh2niyaz", "tarikhniyaz", "tarikh"):
        shapes = Counter()
        for d in r23h:
            v, kind = d.get(key, (None, "empty"))
            if v in (None, ""):
                shapes["empty"] += 1
            else:
                s = str(v)
                if kind == "n":
                    shapes["excelSerial" if len(s) < 12 else "bigNumber"] += 1
                elif re.fullmatch(r"\d{4}/\d{1,2}/\d{1,2}( \d{1,2}:\d{2}(:\d{2})?)?", s):
                    shapes["jalaliText"] += 1
                elif re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}( \d{1,2}:\d{2})?", s):
                    shapes["gregText_mdy"] += 1
                else:
                    shapes["other"] += 1
        print("23", key, dict(shapes))
    for key in ("CreateDate", "CreateDatePersian", "PersianAcceptanceDate", "tarikh"):
        shapes = Counter()
        for d in r67h:
            v, kind = d.get(key, (None, "empty"))
            if v in (None, ""):
                shapes["empty"] += 1
            else:
                s = str(v)
                if kind == "n":
                    shapes["excelSerial" if len(s) < 12 else "bigNumber"] += 1
                elif re.fullmatch(r"\d{4}/\d{1,2}/\d{1,2}( \d{1,2}:\d{2}(:\d{2})?)?", s):
                    shapes["jalaliText"] += 1
                elif re.match(r"\d{1,2}/\d{1,2}/\d{4}", s):
                    shapes["gregishText"] += 1
                else:
                    shapes["other"] += 1
        print("67", key, dict(shapes))

    # ---------- order index ----------
    orders = {}
    for d in r23h:
        fn = txt(d, "FormNumber")
        no = re.sub(r"\D", "", txt(d, "shomarehparvandeh"))
        if len(no) == 8:
            orders[no] = {"form": fn, "status": txt(d, "FormStatus")}
    tail5 = defaultdict(list)
    for no in orders:
        tail5[no[-5:]].append(no)
    print("\norders with order number:", len(orders), "unique tails:", len(tail5),
          "ambiguous tails:", sum(1 for v in tail5.values() if len(v) > 1))

    line_no = defaultdict(dict)
    for d in r23i:
        fn = txt(d, "FormNumber")
        it = txt(d, "koamaliati")
        try:
            line_no[fn][int(float(it))] = True
        except ValueError:
            pass

    # ---------- 67 line reference resolution ----------
    def resolve(ref):
        """Return (orderNo or None, how) using the documented serial = center7 + tail5."""
        s = ref.strip()
        if not s:
            return None, "empty"
        digits = re.sub(r"\D", "", s)
        if not digits:
            return None, "nodigits"
        if re.search(r"[eE]\+", s):
            return None, "scientific"
        if len(digits) == 8 and digits.startswith("23"):
            return digits if digits in orders else None, "order8"
        if len(digits) in (11, 12, 13, 14):
            d2 = digits.zfill(12)
            cand = tail5.get(d2[-5:])
            if cand and len(cand) == 1:
                return cand[0], "serial_tail5"
            if cand:
                return None, "serial_tail5_ambiguous"
            return None, "serial_tail5_miss"
        return None, "other"

    res = Counter()
    link_line = Counter()
    for d in r67i:
        ref = txt(d, "shomaredarkhast")
        order, how = resolve(ref)
        res[how] += 1
        if not order:
            continue
        it = txt(d, "ITNO") or txt(d, "ITNO_30")
        try:
            ln = int(float(it))
        except ValueError:
            ln = None
        form = orders[order]["form"]
        if ln is not None and ln in line_no.get(form, {}):
            link_line["line_exact"] += 1
        else:
            link_line["order_only"] += 1
    print("\n### 67 LINE REF RESOLUTION")
    print(dict(res))
    print("line link result:", dict(link_line))

    # status of the 67 lines that link
    def doc_status(d):
        return txt(d, "FormStatus")

    form_status = {txt(d, "FormNumber"): doc_status(d) for d in r67h}
    st = Counter()
    for d in r67i:
        order, how = resolve(txt(d, "shomaredarkhast"))
        if order:
            st[form_status.get(txt(d, "FormNumber"), "?")] += 1
    print("status of 67 forms on linked lines:", dict(st))

    # header-level order ref coverage
    hdr = Counter()
    for d in r67h:
        s = re.sub(r"\D", "", txt(d, "shomarehsefaresh"))
        hdr["empty" if not s else ("len8" if len(s) == 8 else "len%d" % len(s))] += 1
    print("67 header shomarehsefaresh:", dict(hdr))

    # ---------- 23 order years ----------
    yrs = Counter(txt(d, "FormNumber").split("/")[0] for d in r23h if "/" in txt(d, "FormNumber"))
    print("\n23 forms per year:", dict(sorted(yrs.items())))

    # ---------- how many deliverable lines have a real MESC ----------
    mesc_kind = Counter()
    for d in r67i:
        code = txt(d, "MESC") or txt(d, "MESC_42")
        if not code:
            mesc_kind["none"] += 1
            continue
        digits = re.sub(r"\D", "", code)
        mesc_kind["len%d" % len(digits)] += 1
    print("67 mesc digit lengths:", dict(sorted(mesc_kind.items())))

    # ---------- correction / amendments ----------
    print("\ncorrections (bargdarkhastavaliyeh_22 TRUE):",
          sum(1 for d in r23h if txt(d, "bargdarkhastavaliyeh_22").upper() == "TRUE"),
          "| eslah non-empty:", sum(1 for d in r23h if txt(d, "eslah")))
    print("forms with no items:", sum(1 for d in r23h if txt(d, "FormNumber") not in
                                       {txt(x, "FormNumber") for x in r23i if txt(x, "sharhkala")}))


if __name__ == "__main__":
    main()
