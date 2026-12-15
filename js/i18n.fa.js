/* Persian UI strings and fixed vocabulary. One place for all labels. */
var App = App || {};

App.i18n = {
  appTitle: "سفارشات و وضعیت اقلام",
  forms: { f23: "فرم ۲۳", f67: "فرم ۶۷" },

  /* The 13 report headers, in the order the user asked for (Arabic ي in تاريخ, وضعيت and رديف kept). */
  reportHeaders: [
    "رديف",
    "شماره فرم",
    "متقاضی/نام",
    "شماره نامه",
    "پروژه / واحد",
    "واحد",
    "متقاضی/اداره",
    "تاريخ صدور",
    "وضعيت",
    "واحد کالا",
    "شرح",
    "شماره 67M",
    "شماره سفارش"
  ],

  /* extra columns, only on screen or when the user ticks «ستون‌های تحلیلی» */
  analysisHeaders: [
    "شماره سریال",
    "تاریخ ایجاد شمسی",
    "تاریخ ایجاد میلادی",
    "واحدها",
    "درصد تحویل",
    "باقی‌مانده",
    "وضعیت سطر",
    "کارشناس خرید",
    "سطح خرید",
    "فوریت"
  ],

  state: {
    PENDING: "در انتظار پرونده",
    OPEN: "باز",
    PARTIAL: "تحویل جزئی",
    DONE: "کامل",
    OVER: "مازاد",
    UNIT: "ناسازگار در واحد",
    NODATA: "بدون اطلاعات",
    CLOSED: "بسته"
  },

  stateClass: {
    PENDING: "b-idle",
    OPEN: "b-warn",
    PARTIAL: "b-info",
    DONE: "b-ok",
    OVER: "b-warn",
    UNIT: "b-bad",
    NODATA: "b-idle",
    CLOSED: "b-idle"
  },

  statusKind: {
    draft: "پیش‌نویس",
    submitted: "ثبت‌شده",
    inprogress: "در جریان",
    final: "تایید نهایی",
    cancelled: "لغو/ابطال"
  },

  /* issue codes shown on the «سلامت داده» page */
  issues: {
    MISSING_SHEET: "شیت لازم پیدا نشد",
    MISSING_KEY: "ستون لازم در شیت نیست",
    BAD_ORDER_NO: "شماره سفارش نامعتبر",
    PRECISION_LOST: "رقم‌های شماره از دست رفته (صفر ابتدایی یا نماد علمی)",
    QTY_GROUP_CONFLICT: "دو گروه مقدار در فرم ۶۷ اختلاف دارند",
    MESC_CONFLICT: "کد MESC در دو ستون اختلاف دارد",
    UNIT_MISMATCH: "واحد سفارش و تحویل یکسان نیست",
    PLACEHOLDER_DATE: "تاریخ نمونه/پیش‌فرض در فایل",
    UNKNOWN_STATUS: "وضعیت ناشناخته",
    LINK_ORDER_NOT_IN_23: "شماره سفارش در خروجی فرم ۲۳ نیست",
    LINK_WEAK: "اتصال تحویل به سطر سفارش با تطبیق ضعیف انجام شد",
    LINK_UNALLOCATED: "تحویل به سطر مشخصی از سفارش وصل نشد",
    UNLINKED_DELIVERY: "تحویل بدون شماره سفارش (برداشت از انبار)",
    ORPHAN_CHILD: "ردیف بدون سرصفحه",
    CORRECTION_UNRESOLVED: "اصلاحیه قابل تشخیص نیست",
    EMPTY_ITEM_ROW: "ردیف بدون شرح و مقدار (حذف شد)",
    TOTAL: "جمع"
  }
};
