/* Sheet signatures, required keys and the editable default mappings. */
var App = App || {};

App.schema = {
  /* A sheet is identified by a key that exists in row 1 (never by name or position). */
  signatures: {
    f23: [
      { sig: "bargdarkhastavaliyeh", role: "header" },
      { sig: "koamaliati", role: "items" },
      { sig: "shoreserial1", role: "serial" },
      { sig: "modatzamankharid", role: "purchase" }
    ],
    f67: [
      { sig: "SHOMARESERIYAl", role: "header" },
      { sig: "ITEMDESCRIPTION", role: "items" }
    ]
  },

  /* Only the keys the app reads. A missing one stops the import with a clear message. */
  required: {
    "f23.header": ["FormNumber", "FormStatus", "FormStatusReason", "CreateDate", "CreateDatePersian",
      "Creator", "Applicant", "AcceptanceDate", "PersianAcceptanceDate", "bargdarkhastavaliyeh_22",
      "eslah", "tarikh2niyaz",
      "shomarehparvandeh", "manbakharid", "tarikhniyaz", "noetayeh", "shomareanbar", "noekharidd1d",
      "satehkharid", "mamorkharid1", "namemodirrr", "reisvahed"],
    "f23.items": ["FormNumber", "koamaliati"],
    "f23.serial": ["FormNumber", "shoreserial1", "shomaremarkaz", "tedadaghlam"],
    "f23.purchase": ["FormNumber", "shomareresid_90", "ravalkharid", "nameforoshandeh"],
    "f67.header": ["FormNumber", "FormStatus", "FormStatusReason", "CreateDate", "CreateDatePersian",
      "Applicant", "PersianAcceptanceDate", "shomarehdarkhast", "shomaremovaghat", "shomarehanbar",
      "tedad", "shomarehsefaresh", "noekharid", "tarikh", "tozihat1lozom", "nametahvil",
      "shomarepersoneli", "namevahed"],
    "f67.items": ["FormNumber", "quantity", "UNIT1", "MESC", "ITNO", "ITEMDESCRIPTION",
      "shomaredarkhast", "quantity_1", "UNIT2", "MESC_42", "ITNO_30"]
  },

  /* Keys the app reads but some exports do not have. A missing one gives a warning,
     not an error: the related report cells and filters stay blank. */
  optional: {
    "f23.header": ["jahatestefadeh", "tozihat2", "jahatestefadeh_27", "foriatkharid", "reisemoteghazi11"],
    "f23.items": ["sharhkala", "meghdar", "vahedkala", "shomaretabaghehbandi"]
  },

  /* Another spelling of a column key in a newer export. When the exact key is
     missing, the first header cell that matches one of these patterns is read as
     the canonical key, with a warning. */
  aliases: {
    "jahatestefadeh": [/^jahatestefadeh$/i],
    "tozihat2": [/^tozihat_?2$/i],
    "jahatestefadeh_27": [/^jahatestefadeh_?27$/i],
    "foriatkharid": [/^foriat/i],
    "reisemoteghazi11": [/^reisemoteghazi/i, /^edaremoteghazi/i, /^dept/i],
    "sharhkala": [/^sharhkala/i, /sharh.*kala/i, /kala.*sharh/i, /^itemdesc/i, /^description$/i, /^desc$/i]
  },

  /* Values that are system defaults in the source, never real business values. */
  placeholderDates: ["1398/02/14", "1398/04/01"],
  placeholderValues: ["1", "1111111111"],

  /* Form 23 / 67 status -> kind. Unknown statuses are listed on the data-quality page. */
  statusMap: {
    "پیش نویس": "draft",
    "ثبت": "submitted",
    "در جریان": "inprogress",
    "تایید نهایی": "final",
    "ابطال": "cancelled",
    "لغو": "cancelled",
    "رد": "cancelled"
  },

  /* Unit aliases: identity only. No conversion factor is shipped. */
  unitAliases: {
    "عدد.": "عدد",
    ".عدد": "عدد",
    "قطعه": "عدد",
    "عددس": "عدد",
    "مترمربع": "متر مربع",
    "متر مربع": "متر مربع",
    "کیلو گرم": "کیلوگرم",
    "کیلوگرم": "کیلوگرم",
    "میلی لیتر": "میلی لیتر",
    "میلی‌لیتر": "میلی لیتر",
    "م³": "متر مکعب",
    "متر مکعب": "متر مکعب"
  },

  /* Explicit conversions. Empty by default: the user decides. */
  unitConversions: [],

  /* Lines that are services, not goods. */
  serviceKeywords: ["نصب", "راه اندازی", "راه‌اندازی", "کابل کشی", "کابل‌کشی", "لوله گذاری", "لوله‌گذاری",
    "تعمیر", "خرابی", "برنامه نرم افزاری", "برنامه نرم‌افزاری", "اجرا", "سرویس", "ساخت", "بازسازی",
    "تراش", "رنگ آمیزی", "عایق کاری", "کالیبراسیون", "تست", "بازرسی"]
};
