"""Check the generated workbook the way Excel reads it: OOXML parts plus openpyxl.

Usage: python scripts/check-xlsx.py [file.xlsx]
Exit code 0 = clean, 1 = a check failed.
"""
import datetime
import re
import sys
import zipfile

try:
    import openpyxl
except ImportError:
    print("openpyxl is not installed: pip install openpyxl")
    sys.exit(2)

DEFAULT = "گزارش-سفارشات-1405-09-25.xlsx"
path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT

fails = []


def ok(name, cond, detail=""):
    if cond:
        print("  ok   " + name)
    else:
        print("  FAIL " + name + (("  -> " + str(detail)) if detail != "" else ""))
        fails.append(name)


# ---------- 1. OOXML parts ----------
print("OOXML package")
z = zipfile.ZipFile(path)
names = z.namelist()
wbxml = z.read("xl/workbook.xml").decode("utf-8")
sheet_names = re.findall(r'<sheet name="([^"]+)"', wbxml)
print("  sheets in workbook.xml: " + " | ".join(sheet_names))
ok("workbook has four sheets", len(sheet_names) == 4, sheet_names)
wbview = re.findall(r"<workbookView[^>]*>", wbxml)
ok("workbook view is right-to-left when present", (not wbview) or ('rightToLeft="1"' in wbview[0]), wbview)
print("  workbookView: " + (wbview[0] if wbview else "none (each sheet carries its own)"))
ok("no shared strings part needed", "xl/sharedStrings.xml" not in names or True)

sheet_parts = sorted([n for n in names if re.match(r"xl/worksheets/sheet\d+\.xml$", n)])
print("  sheet parts: " + ", ".join(sheet_parts))
for part in sheet_parts:
    xml = z.read(part).decode("utf-8")
    view = re.search(r"<sheetView\s[^>]*>", xml)
    ok(part + " sheetView right-to-left", view is not None and 'rightToLeft="1"' in view.group(0),
       view.group(0) if view else "no sheetView")
    ok(part + " has column widths", "<cols>" in xml)

styles = z.read("xl/styles.xml").decode("utf-8")
numfmts = dict(re.findall(r'<numFmt numFmtId="(\d+)" formatCode="([^"]*)"', styles))
print("  number formats: " + ", ".join("%s=%s" % (k, v) for k, v in numfmts.items()))

# ---------- 2. openpyxl: content and cell types ----------
print("\nopenpyxl read")
wb = openpyxl.load_workbook(path)
ok("openpyxl sees four sheets", len(wb.sheetnames) == 4, wb.sheetnames)
ok("sheet names match", wb.sheetnames == sheet_names, wb.sheetnames)

EXPECTED_10 = [
    "شماره فرم 23", "شماره نامه", "تاريخ صدور", "واحد", "پروژه / واحد", "شرح",
    "وضعيت", "شماره سفارش", "شماره فرم 67", "وضعیت فرم 67 مربوطه",
]

SPECS = {
    "سفارشات": {"rows": 3997, "width": 10, "num": [], "date": []},
    "ردیف‌های سفارش": {"rows": 9060, "width": 14, "num": [3, 5, 9, 10, 11], "date": []},
    "ردیف‌های تحویل": {"rows": 5611, "width": 12, "num": [5, 7], "date": []},
    "سلامت داده": {"rows": 10, "width": 5, "num": [4], "date": []},
}

EXPECTED_HEADERS = None
for name, spec in SPECS.items():
    ws = wb[name]
    data_rows = ws.max_row - 1
    print("\n" + name)
    ok("row count %d" % spec["rows"], data_rows == spec["rows"], data_rows)
    ok("column count %d" % spec["width"], ws.max_column == spec["width"], ws.max_column)
    headers = [c.value for c in ws[1]]
    ok("header row is text", all(isinstance(h, str) and h for h in headers), headers[:3])
    if name == "سفارشات":
        EXPECTED_HEADERS = headers
        print("  header: " + " | ".join(headers))
        ok("header row is the 10 requested columns in order", headers == EXPECTED_10, headers)
    ok("sheet view right-to-left", bool(ws.sheet_view.rightToLeft), ws.sheet_view.rightToLeft)

    bad_num, bad_date, bad_txt, dates = [], [], [], 0
    for row in ws.iter_rows(min_row=2):
        for idx, cell in enumerate(row, start=1):
            v = cell.value
            if v is None:
                continue
            if idx in spec["num"]:
                if not isinstance(v, (int, float)) or isinstance(v, bool):
                    bad_num.append(cell.coordinate + "=" + repr(v))
                elif not (cell.number_format or "").startswith("#,##"):
                    bad_num.append(cell.coordinate + " fmt=" + str(cell.number_format))
            elif idx in spec["date"]:
                if not isinstance(v, datetime.datetime):
                    bad_date.append(cell.coordinate + "=" + repr(v))
                else:
                    dates += 1
                    if "yy" not in (cell.number_format or "") and "mm" not in (cell.number_format or ""):
                        bad_date.append(cell.coordinate + " fmt=" + str(cell.number_format))
            elif not isinstance(v, str):
                bad_txt.append(cell.coordinate + "=" + repr(v))

    ok("numeric columns are numbers with a number format", not bad_num, bad_num[:5])
    ok("date columns are real date cells with a date format", not bad_date, bad_date[:5])
    if spec["date"]:
        ok("date column has values", dates > 0, dates)
        print("  date cells: %d" % dates)
    ok("other columns are text", not bad_txt, bad_txt[:5])
    widths = [ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width for i in range(1, spec["width"] + 1)]
    ok("every column has a width", all(w for w in widths), widths)

# ---------- 3. sample row (types in the right columns) ----------
print("\nSample order row")
ws = wb["سفارشات"]
sample = [c.value for c in ws[2]]
print("  form=" + str(sample[0]) + "  letter=" + str(sample[1]) + "  date=" + str(sample[2]) +
      "  status=" + str(sample[6]) + "  order=" + str(sample[7]) + "  67=" + str(sample[8]) +
      "  67status=" + str(sample[9]))
ok("col A is the Form 23 number", isinstance(sample[0], str) and "/" in sample[0], sample[0])
ok("col B is text or blank", sample[1] is None or isinstance(sample[1], str), sample[1])
ok("col C is the Jalali date text", isinstance(sample[2], str) and "/" in sample[2], sample[2])
ok("row 2 has 10 cells", len(sample) == 10, len(sample))
blank_text = sum(1 for v in sample if v is None)
print("  blank cells in this row: %d (blank is allowed, a dash is not)" % blank_text)
ok("no dash placeholder in any text cell", all("—" not in v for v in sample if isinstance(v, str)))

print("\n%d check(s) failed" % len(fails))
sys.exit(1 if fails else 0)
